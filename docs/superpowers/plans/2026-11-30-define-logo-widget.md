# Define a Logo Widget Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a second widget to the Widgets space that builds a logo from a regular polygon or circle with per-side styling, runs it through up to five geometric transformations, and downloads SVG + PNG + a favicon set + a YAML definition as one ZIP, entirely in the browser.

**Architecture:** Per-side styling is **cast into filled polygons** (stroke-to-path) *before* any transformation runs, so styling is a per-feature attribute that survives topology changes — and so SVG, which cannot express per-side stroke widths, can represent the result at all. Every ring stays **convex** through the whole pipeline, which is why offsetting never self-intersects and no polygon-boolean library is needed. Two independent serializers (SVG string, canvas draw calls) read one `LogoGeometry`, so the preview and every exported raster derive from identical geometry. Binary containers (PNG `tEXt`, ICO, ZIP) are hand-rolled over `Uint8Array`, which costs little because all three need the same CRC32.

**Tech Stack:** TypeScript (strict), Astro 7, Zod 4, Tailwind 4, vitest + @vitest/coverage-v8, happy-dom. **No new dependencies.**

**Spec:** `docs/superpowers/specs/2026-11-30-define-logo-widget-design.md`

**A note on this plan's density.** The repo's earlier plans inline every test body because they were written for a context-free executor. This one inlines code only where the algorithm is subtle (vertex numbering, unequal-width joins, the binary container layouts) and otherwise gives exact signatures plus the assertions each test must make. The spec is the companion document and carries every formula; read both. Where a formula is needed, this plan cites the spec section rather than restating it, so the two cannot drift.

## Global Constraints

- All work happens in `site/`. Run all commands from `site/`.
- Coverage is enforced at `thresholds: { 100: true, perFile: true }` over `scripts/**/*.ts` and `src/**/*.ts` (`vitest.config.ts`). **Every new line needs a test in the same task.** Full suite: `npm test`. Single file: `npx vitest run tests/<file>.test.ts`.
- **Object keys, interface members, and schema fields are ordered alphabetically** (`site/CLAUDE.md`). Follow it in every object literal, interface, and YAML block. Function parameters and array elements are *not* subject to this — side styles stay in side order.
- Vitest globals are **not** enabled — import `describe`, `it`, `expect`, `vi` explicitly from `vitest`.
- DOM tests opt in per file with a `// @vitest-environment happy-dom` docblock on line 1. The global environment is `node`.
- **happy-dom has no real canvas and its `getBoundingClientRect()` returns zeros.** No logic may depend on measured element geometry or on a live 2D context. Both arrive through parameters — which the renderer split already requires.
- `sharp`, `js-yaml`, and `exifr` are **devDependencies for the Node CLI only** and must never be imported from `src/`. Browser code hand-renders YAML.
- Geometry is in **user units, origin at canvas centre, y-axis up**, so counter-clockwise is positive. The y-flip happens once per renderer. Default canvas size `S = 1024`; default circumradius `0.4 * S = 409.6`.
- Valid side counts are **`1` (circle) or `3`–`8`**. `0` and `2` are rejected with an error result, never an exception.
- Transformation pipelines are capped at **5 steps**.
- **Convexity is a pipeline invariant.** It is why no boolean library is needed. `transform.ts` must carry a comment saying so, and every operation needs a convexity-preservation test. The first operation that can produce a non-convex ring breaks the invariant and does require a boolean library.
- Use a narrow `/* v8 ignore */` only for lines that would require really exiting the process or exec'ing a real CLI. Nothing in this plan qualifies.

---

### Task 1: Extract the widget registry and register the new widget

The registry currently lives inside the file named after widget #1, which stops making sense the moment there are two widgets.

**Files:**
- Create: `site/src/lib/widgets.ts`
- Modify: `site/src/lib/balance-accounts.ts` — delete the `Widget` interface (lines 19-35) and `WIDGETS` (lines 39-50). `DEFAULT_CURRENCY` (line 37) **stays** in `balance-accounts.ts`; it is currency logic, not registry.
- Modify: `site/src/components/WidgetPanel.astro:2` — import `WIDGETS` from `'../lib/widgets'`.
- Modify: `site/src/pages/widgets.astro:4` — split the import: `WIDGETS` from `'../lib/widgets'`, `DEFAULT_CURRENCY` and `currencyOptions` from `'../lib/balance-accounts'`.
- Create: `site/tests/widgets.test.ts`
- Modify: `site/tests/balance-accounts-currency.test.ts` — move the whole `describe('WIDGETS', …)` block (lines 122-180) into the new test file and drop `WIDGETS` from its import on line 4.

> The spec says these assertions live in `tests/balance-accounts.test.ts`. They are actually in `tests/balance-accounts-currency.test.ts:122-180`. Trust this plan.

**Interfaces:**
- Consumes: nothing.
- Produces: `src/lib/widgets.ts` exporting `interface Widget { id: string; intro?: string; introLabel?: string; name: string; summary: string }` (unchanged shape, including both doc comments) and `const WIDGETS: Widget[]`. `WIDGETS` gains a second entry with `id: 'define-logo'`, placed **after** `balance-accounts` — the array is display order, not alphabetical, and `widgets.astro` expands `WIDGETS[0]` by default.

- [ ] **Step 1: Move the registry**

Create `site/src/lib/widgets.ts` with a module docblock explaining that the registry is separate from any one widget's logic, then the `Widget` interface and `WIDGETS` moved verbatim from `balance-accounts.ts`, plus the new entry:

```ts
  {
    id: 'define-logo',
    intro:
      'Favicon sizes follow the set produced by the Python package <a href="https://pypi.org/project/favicons/" target="_blank" rel="noopener noreferrer" class="underline hover:text-clay">favicons</a>, with a multi-size <code>.ico</code> in place of its single 64×64.',
    introLabel: 'What the favicon set is based on',
    name: 'Define a Logo',
    summary:
      'Build a mark from a polygon or circle, transform it, and download SVG, PNG, and a full favicon set as one ZIP.',
  },
```

- [ ] **Step 2: Update the three importers**

`WidgetPanel.astro:2`, `widgets.astro:4`, and `tests/balance-accounts-currency.test.ts:4`.

- [ ] **Step 3: Move the tests**

Create `site/tests/widgets.test.ts` holding the moved `describe('WIDGETS', …)` block, importing `WIDGETS` from `'../src/lib/widgets'`. Then **widen the moved assertions**, which currently hard-code `WIDGETS[0]`:

```ts
  it('registers both widgets with unique ids', () => {
    expect(WIDGETS.map((w) => w.id)).toEqual(['balance-accounts', 'define-logo']);
  });

  it('gives every widget a name and a summary', () => {
    for (const widget of WIDGETS) {
      expect(widget.name.length).toBeGreaterThan(0);
      expect(widget.summary.length).toBeGreaterThan(0);
    }
  });
```

The existing intro-related assertions (lines 135-180) already loop over `WIDGETS` and will cover the new entry's intro HTML unchanged — including whatever rule they enforce about `target="_blank"` needing `rel="noopener"`. Run them and satisfy them rather than relaxing them.

- [ ] **Step 4: Verify**

Run: `npx vitest run tests/widgets.test.ts tests/balance-accounts-currency.test.ts tests/balance-accounts.test.ts`
Expected: PASS. Then `npx astro check` to confirm both `.astro` imports resolve.

> The build will now **fail** until Task 12 adds a `WidgetPanel` for `define-logo`? **No** — `WidgetPanel.astro` throws only on a panel whose id is *absent from* `WIDGETS`, not on a registry entry with no panel. A registered widget with no panel renders a card that expands to nothing. That is the expected intermediate state for Tasks 1-11.

- [ ] **Step 5: Commit**

```bash
git add site/src/lib/widgets.ts site/src/lib/balance-accounts.ts site/src/components/WidgetPanel.astro site/src/pages/widgets.astro site/tests/widgets.test.ts site/tests/balance-accounts-currency.test.ts
git commit -m "refactor: extract widget registry and register Define a Logo"
```

---

### Task 2: Split the client script per widget

`widgets-client.ts` holds panel switching *and* the whole of balance-accounts under one `if (…)` guard over eight elements. Two widgets in one file is untenable.

**Files:**
- Create: `site/src/scripts/widget-balance-accounts.ts`
- Modify: `site/src/scripts/widgets-client.ts` — reduce to panel switching plus init calls.
- Modify: `site/tests/widgets-client.test.ts` — unchanged assertions, but see Step 3.

**Interfaces:**
- Consumes: `src/lib/balance-accounts` (unchanged exports).
- Produces: `widget-balance-accounts.ts` exporting `initBalanceAccounts(): void`, which keeps the existing eight-element guard internally and returns silently when the markup is absent. `widgets-client.ts` keeps its module-scope side effect and exports nothing.

- [ ] **Step 1: Move the balance-accounts body**

Create `widget-balance-accounts.ts`. Move lines 50-144 of `widgets-client.ts` plus its element lookups (lines 13-20) and the eight-element guard (lines 22-31) into an exported `initBalanceAccounts()`. The `EM_DASH` constant goes with it. Element lookups must happen **inside** the function, not at module scope, so tests can re-render markup and re-init.

- [ ] **Step 2: Slim widgets-client.ts**

```ts
import { initBalanceAccounts } from './widget-balance-accounts';

const cards = document.querySelectorAll<HTMLButtonElement>('[data-widget-card]');
const panels = document.querySelectorAll<HTMLElement>('[data-widget-panel]');
const summaries = document.querySelectorAll<HTMLElement>('[data-widget-summary]');

const selectWidget = (id: string): void => {
  for (const panel of panels) panel.hidden = panel.dataset.widgetPanel !== id;
  for (const summary of summaries) summary.hidden = summary.dataset.widgetSummary !== id;
  for (const card of cards) {
    card.setAttribute('aria-expanded', String(card.dataset.widgetCard === id));
  }
};

for (const card of cards) {
  card.addEventListener('click', () => selectWidget(card.dataset.widgetCard!));
}

initBalanceAccounts();
```

Task 13 adds `initDefineLogo()` to this file. Note that panel switching no longer sits behind the balance-accounts guard — which is a **fix**: previously a page with widget cards but no balance-accounts markup got no panel switching at all.

- [ ] **Step 3: Keep the existing DOM tests green**

`tests/widgets-client.test.ts` imports the module for its side effect and should keep passing untouched, including `'does nothing when the widgets markup is absent'`. Verify that last test still holds: with `<div>not the widgets page</div>`, all three `querySelectorAll` calls return empty lists and `initBalanceAccounts()` returns at its guard, so the import resolves without throwing.

Coverage note: `widget-balance-accounts.ts` is now a separate file under the per-file gate. The existing suite exercises it through the same import, so its lines stay covered — but confirm with the coverage run in Step 4 rather than assuming.

- [ ] **Step 4: Verify**

Run: `npx vitest run tests/widgets-client.test.ts` then `npm test`
Expected: PASS, with 100% on both new files.

- [ ] **Step 5: Commit**

```bash
git add site/src/scripts/widget-balance-accounts.ts site/src/scripts/widgets-client.ts
git commit -m "refactor: split widget client scripts per widget"
```

---

### Task 3: Base geometry (`src/lib/logo/geometry.ts`)

Points, rings, the base polygon's exact vertex angles, circle flattening, and the shared arc-segment count.

**Files:**
- Create: `site/src/lib/logo/geometry.ts`
- Create: `site/tests/logo-geometry.test.ts`

**Interfaces:**
- Consumes: nothing. This module must stay dependency-free.
- Produces:

```ts
export interface Point { x: number; y: number }
export interface Ring { points: Point[] }          // closed, CCW, first point not repeated

export const DEFAULT_CANVAS_SIZE = 1024;
export const DEFAULT_CURVE_RESOLUTION = 0.25;
export const MAX_SIDES = 8;
export const MIN_POLYGON_SIDES = 3;

export type GeometryResult<T> = { ok: true; value: T } | { ok: false; error: string };

export function vertexAngles(sides: number): number[];        // radians, CCW from +x
export function basePolygon(sides: number, circumradius: number): GeometryResult<Ring>;
export function arcSegments(radius: number, sweep: number, tolerance: number): number;
export function flattenArc(
  centre: Point, startAngle: number, sweep: number,
  radiusAt: (t: number) => number, segments: number,
): Point[];
export function outwardNormal(from: Point, to: Point): Point;
export function ringArea(ring: Ring): number;                 // signed; positive when CCW
export function isConvex(ring: Ring): boolean;
```

`GeometryResult` is the error convention for this whole `logo/` directory: invalid input returns `{ ok: false, error }`, never throws, so the UI can show a message and the tests can assert on the error path.

- [ ] **Step 1: Write the failing tests**

The three worked vertex checks from the spec are the load-bearing ones. Angles in degrees for legibility; convert in the test.

```ts
const deg = (radians: number[]): number[] => radians.map((r) => Math.round((r * 180) / Math.PI));

describe('vertexAngles', () => {
  it('puts vertex 0 at 12 o_clock for odd side counts', () => {
    expect(deg(vertexAngles(3))).toEqual([90, 210, 330]);
    expect(deg(vertexAngles(5))).toEqual([90, 162, 234, 306, 18]);
  });

  it('puts a horizontal side 0 on top for even side counts', () => {
    expect(deg(vertexAngles(4))).toEqual([45, 135, 225, 315]);
    expect(deg(vertexAngles(6))).toEqual([60, 120, 180, 240, 300, 0]);
  });

  it('increments counter-clockwise', () => {
    const angles = vertexAngles(5);
    for (let i = 1; i < angles.length; i += 1) {
      // Unwrapped, each step is a positive +360/n turn.
      const step = ((angles[i] - angles[i - 1] + 2 * Math.PI) % (2 * Math.PI));
      expect(step).toBeCloseTo((2 * Math.PI) / 5, 10);
    }
  });
});
```

For `n = 4` and `n = 6`, additionally assert the top side really is horizontal, which is the property the angle formula exists to produce:

```ts
it('makes side 0 horizontal for even side counts', () => {
  for (const n of [4, 6, 8]) {
    const ring = basePolygon(n, 100);
    expect(ring.ok).toBe(true);
    if (!ring.ok) return;
    const [v0, v1] = ring.value.points;
    expect(v0.y).toBeCloseTo(v1.y, 10);
    expect(v0.y).toBeGreaterThan(0);          // on top, not underneath
    expect(v1.x).toBeLessThan(v0.x);          // running CCW, i.e. leftward along the top
  }
});
```

Then: `basePolygon` rejects `0` and `2` with `{ ok: false }` and a message naming the valid range; rejects `9`; rejects a non-integer and a non-positive circumradius; `sides: 1` returns a ring that is the flattened circle. `outwardNormal` for `n = 4` side 0 returns `(0, 1)` — the spec's worked check. `ringArea` is positive for `basePolygon` output (proving CCW) and negative for a reversed ring. `isConvex` is true for every `basePolygon(n)` and false for a hand-written dart. `arcSegments` honours the tolerance monotonically (smaller tolerance never yields fewer segments), returns `1` when `tolerance >= radius` — the domain guard from the spec — and never returns `0`.

- [ ] **Step 2: Run to verify failure**

Run: `npx vitest run tests/logo-geometry.test.ts`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement**

`vertexAngles` implements the spec's two-case formula directly:

```ts
export function vertexAngles(sides: number): number[] {
  const step = (2 * Math.PI) / sides;
  // Odd: vertex 0 at 12 o'clock. Even: back off half a step so side 0 — which
  // runs vertex 0 to vertex 1 — straddles the vertical and lies horizontal on top.
  const start = sides % 2 === 1 ? Math.PI / 2 : Math.PI / 2 - Math.PI / sides;
  return Array.from({ length: sides }, (_, k) => start + k * step);
}
```

`arcSegments` uses the spec's formula including the `min(tol, r)` domain guard. `flattenArc` takes `radiusAt(t)` so the same function serves constant-radius circular arcs and the Archimedean spiral Task 4 needs — build it here, with one consumer, rather than duplicating it later. `isConvex` checks that every consecutive cross product shares one sign, tolerating zero for collinear points.

For `sides: 1`, `basePolygon` returns `flattenArc` over a full turn at constant radius, with `arcSegments(circumradius, 2π, DEFAULT_CURVE_RESOLUTION)` segments.

> `basePolygon` needs the tolerance for the circle case. Give it an optional fourth parameter `tolerance = DEFAULT_CURVE_RESOLUTION` rather than a separate circle function, so callers have one entry point.

- [ ] **Step 4: Verify**

Run: `npx vitest run tests/logo-geometry.test.ts --coverage`
Expected: PASS, 100% on `src/lib/logo/geometry.ts`.

- [ ] **Step 5: Commit**

```bash
git add site/src/lib/logo/geometry.ts site/tests/logo-geometry.test.ts
git commit -m "feat: add logo base geometry and vertex numbering"
```

---

### Task 4: Stroke-to-path casting (`src/lib/logo/stroke.ts`)

The heart of the design: turn a styled ring into two rings plus `n` styled cells, so styling survives transformation and SVG can express it.

**Files:**
- Create: `site/src/lib/logo/stroke.ts`
- Create: `site/tests/logo-stroke.test.ts`

**Interfaces:**
- Consumes: from `./geometry` — `Point`, `Ring`, `GeometryResult`, `arcSegments`, `flattenArc`, `isConvex`, `outwardNormal`, `vertexAngles`.
- Produces:

```ts
export type JoinStyle = 'bevel' | 'miter' | 'round';

export interface SideStyle { color: string; opacity: number; width: number }

export interface Cell {
  hole?: Ring;        // only the circle populates this: its single cell is an annulus
  ring: Ring;
  style: SideStyle;
}

export interface LogoGeometry {
  interior: Ring;     // inner boundary of the band = the shape interior
  outer: Ring;        // outer boundary of the band
  strokeCells: Cell[];
}

export interface CastInput {
  circumradius: number;
  curveResolution: number;
  miterLimit: number;         // default 4, matching SVG stroke-miterlimit
  sideStyles: SideStyle[];    // length === sides
  sides: number;
  vertexJoins: JoinStyle[];   // length === sides, or 0 when sides === 1
}

export const DEFAULT_MITER_LIMIT = 4;

export function castStroke(input: CastInput): GeometryResult<LogoGeometry>;
```

Note `strokeCells` is **index-aligned with sides**, and `vertexJoins[j]` governs the joint between side `j-1` and side `j` — the spec's numbering. Getting this off by one is the most likely bug in the task; the shared-cut-edge test below catches it.

- [ ] **Step 1: Write the failing tests**

These six are the spec's required cases.

1. **Equal widths make a round join a circular arc.** Cast a hexagon with uniform width, round joins, fine tolerance. For the join wedge points of cell 0, assert every point is equidistant from the shared vertex to within 1e-9. *This is the degeneracy check on the spiral.*
2. **A one-segment round join equals the bevel chord.** Cast twice with a tolerance large enough to force `arcSegments === 1`, once `round` and once `bevel`; assert identical outer rings to within 1e-9.
3. **An unequal-width miter point lies on both offset lines.** Cast a square with widths `[40, 10, 10, 10]`. For the joint between sides 0 and 1, compute the miter point and assert its distance to each of the two offset *lines* is ~0 — not that it is equidistant from the vertex, which it is not. Also assert it is pulled toward the wider side: its distance from side 0's centreline exceeds `10/2`.
4. **Adjacent cells share cut edges exactly.** For a cast with mixed widths and mixed joins, for each `j`, assert the two points cell `j-1` and cell `j` contribute on the cut ray are equal to within 1e-12. *This is the no-seams guarantee.*
5. **The width ceiling returns an error.** A width above roughly twice the inradius self-intersects the inner ring: assert `{ ok: false }` with a message naming the offending side index. Also assert the largest width that *is* valid still succeeds, so the boundary is not off by one.
6. **The miter limit falls back to bevel.** A sharp joint (triangle, wide stroke) with `miterLimit: 1.1` produces the same outer ring as `bevel`; with `miterLimit: 100` it does not.

Plus: `sides: 1` yields exactly one cell carrying a `hole` and an outer `ring`, and `strokeCells` has no `hole` for any polygon; `sideStyles.length !== sides` and `vertexJoins.length !== sides` each return an error; `isConvex(outer)` and `isConvex(interior)` are both true for every valid cast; `interior` has a smaller absolute area than `outer`.

- [ ] **Step 2: Run to verify failure**

Run: `npx vitest run tests/logo-stroke.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement**

Follow the spec's "Stroke-to-path casting" section. Structure it as small named helpers, each independently testable:

- `offsetLine(a, b, distance)` → the side's centreline pushed along its outward normal.
- `lineIntersection(p1, d1, p2, d2)` → used for both miter points and the unconditional inner-side intersection.
- `joinWedge(vertex, normalA, widthA, normalB, widthB, style, miterLimit, tolerance)` → the outer corner points, returning a `Point[]`:
  - `miter` → the single intersection point, **unless** the miter-length ratio exceeds `miterLimit`, in which case fall through to bevel;
  - `bevel` → the two corner points, no interpolation;
  - `round` → `flattenArc` with `radiusAt(t) = wa / 2 + t * (wb / 2 - wa / 2)`, the spec's Archimedean spiral, over `arcSegments(max(wa, wb) / 2, θ, tolerance)` segments.
- `cutRay(normalA, normalB)` → `normalize(nA + nB)`, the bisector the band is cut along.

Compute the cut-ray intersection points **once per joint** and hand the same `Point` objects (or exactly equal values) to both adjoining cells. That is what makes test 4 pass to 1e-12 rather than merely closely; do not recompute per cell.

The width ceiling: for a regular polygon of `n` sides and circumradius `R`, the inradius is `R·cos(π/n)`. Reject when any `width / 2 >= inradius`. For the circle (`sides: 1`), reject when `width / 2 >= circumradius`.

Carry a module docblock stating that the cast is what makes per-side width expressible in SVG at all, and that the outer join style never applies to the inner side.

- [ ] **Step 4: Verify**

Run: `npx vitest run tests/logo-stroke.test.ts --coverage`
Expected: PASS, 100%.

- [ ] **Step 5: Commit**

```bash
git add site/src/lib/logo/stroke.ts site/tests/logo-stroke.test.ts
git commit -m "feat: cast styled polygon strokes to filled geometry"
```

---

### Task 5: Transformation catalog (`src/lib/logo/catalog.ts`)

Pure data. The UI renders its own controls from this, so adding an operation is one entry plus one implementation and no UI change.

**Files:**
- Create: `site/src/lib/logo/catalog.ts`
- Create: `site/tests/logo-catalog.test.ts`

**Interfaces:**
- Consumes: nothing.
- Produces: `ParamSpec` and `TransformSpec` exactly as the spec's "Transformation catalog" section defines them (fields alphabetical), plus:

```ts
export const CATALOG: TransformSpec[];
export const MAX_PIPELINE_STEPS = 5;
export function findTransform(id: string): TransformSpec | undefined;
```

Ten entries, in the spec's table order within each group: affine — `translate`, `rotate`, `scale`, `reflect`, `shear`; shape — `buffer`, `simplify`, `convexHull`, `smooth`, `cornerRadius`.

- [ ] **Step 1: Write the failing tests**

The self-policing assertions matter more than the entry count:

```ts
describe('CATALOG', () => {
  it('gives every parameter a default inside its own bounds', () => {
    for (const spec of CATALOG) {
      for (const param of spec.params) {
        if (typeof param.default !== 'number') continue;
        if (param.min !== undefined) expect(param.default).toBeGreaterThanOrEqual(param.min);
        if (param.max !== undefined) expect(param.default).toBeLessThanOrEqual(param.max);
      }
    }
  });

  it('gives every enum parameter options that include its default', () => {
    for (const spec of CATALOG) {
      for (const param of spec.params) {
        if (param.kind !== 'enum') continue;
        expect(param.options).toBeDefined();
        expect(param.options).toContain(param.default as string);
      }
    }
  });

  it('uses unique ids and unique parameter names within an operation', () => {
    expect(new Set(CATALOG.map((s) => s.id)).size).toBe(CATALOG.length);
    for (const spec of CATALOG) {
      expect(new Set(spec.params.map((p) => p.name)).size).toBe(spec.params.length);
    }
  });

  it('documents every operation with an https docs link and a summary', () => {
    for (const spec of CATALOG) {
      expect(spec.docsUrl).toMatch(/^https:\/\//);
      expect(spec.summary.length).toBeGreaterThan(0);
    }
  });
});
```

Also: `findTransform('buffer')` resolves and `findTransform('nope')` is `undefined`; every `group` is `'affine'` or `'shape'`; integer-kind params have `step: 1`.

> The companion assertion — *every catalog entry has a reachable implementation* — belongs in Task 6's test file, where the implementation map exists. Do not stub it here.

- [ ] **Step 2-4: Run (FAIL), implement, run (PASS)**

Run: `npx vitest run tests/logo-catalog.test.ts --coverage`

Bounds worth getting right, since they become the UI's thresholds: `rotate.degrees` −360…360 step 1; `scale.sx`/`sy` 0.05…20 step 0.05 (never 0, which would collapse the ring to a line); `buffer.distance` −256…256 (signed, per the spec); `simplify.tolerance` 0…64; `smooth.iterations` integer 1…5 (Chaikin quadruples point count each pass, so 5 is already 32×); `cornerRadius.radius` 0…256; `reflect.axis` enum `['line', 'x', 'y']` (alphabetical) defaulting to `'x'`; `buffer.join` enum `['bevel', 'miter', 'round']` defaulting to `'round'`.

`docsUrl` targets: MDN `transform-function` anchors for the affine five; Wikipedia for Douglas–Peucker (`simplify`), the Chaikin/subdivision reference (`smooth`), and Andrew's monotone chain (`convexHull`); Shapely's `buffer` docs for `buffer`.

- [ ] **Step 5: Commit**

```bash
git add site/src/lib/logo/catalog.ts site/tests/logo-catalog.test.ts
git commit -m "feat: add logo transformation catalog as data"
```

---

### Task 6: Transformations and pipeline (`src/lib/logo/transform.ts`)

Ten operations plus the sequential runner. Convexity is preserved by every one of them — the invariant the whole design rests on.

**Files:**
- Create: `site/src/lib/logo/transform.ts`
- Create: `site/tests/logo-transform.test.ts`

**Interfaces:**
- Consumes: `./catalog` (`CATALOG`, `MAX_PIPELINE_STEPS`, `findTransform`), `./geometry` (`Point`, `Ring`, `GeometryResult`, `arcSegments`, `flattenArc`, `isConvex`), `./stroke` (`LogoGeometry`).
- Produces:

```ts
export interface TransformStep { op: string; params: Record<string, number | string> }
export type Matrix = readonly [number, number, number, number, number, number]; // a b c d e f

export function identityMatrix(): Matrix;
export function composeMatrix(outer: Matrix, inner: Matrix): Matrix;
export function matrixForStep(step: TransformStep): Matrix | null;   // null for shape ops
export function applyMatrixToRing(matrix: Matrix, ring: Ring): Ring;

export function bufferRing(ring: Ring, distance: number, join: string, tolerance: number): Ring;
export function convexHullRing(ring: Ring): Ring;
export function cornerRadiusRing(ring: Ring, radius: number, tolerance: number): Ring;
export function simplifyRing(ring: Ring, tolerance: number): Ring;
export function smoothRing(ring: Ring, iterations: number): Ring;

export function runPipeline(
  geometry: LogoGeometry, steps: TransformStep[], tolerance: number,
): GeometryResult<LogoGeometry>;
```

- [ ] **Step 1: Write the failing tests**

**The convexity sweep is the tripwire.** One test, every operation, driven off the catalog so a new entry cannot be added without being covered:

```ts
it('preserves convexity for every catalog operation', () => {
  const base = basePolygon(6, 100);
  expect(base.ok).toBe(true);
  if (!base.ok) return;
  for (const spec of CATALOG) {
    const params = Object.fromEntries(spec.params.map((p) => [p.name, p.default]));
    const result = runPipeline(geometryFrom(base.value), [{ op: spec.id, params }], 0.25);
    expect(result.ok, `${spec.id} failed`).toBe(true);
    if (!result.ok) continue;
    expect(isConvex(result.value.outer), `${spec.id} broke convexity`).toBe(true);
    expect(isConvex(result.value.interior), `${spec.id} broke convexity`).toBe(true);
  }
});
```

This doubles as the catalog's reachability test: an entry with no implementation returns `{ ok: false }` and fails here. Add an explicit assertion to that effect too, so the intent is legible:

```ts
it('implements every catalog operation', () => {
  for (const spec of CATALOG) expect(matrixForStep({ op: spec.id, params: {} }) !== undefined).toBe(true);
});
```

Then, per operation: `translate` moves the centroid by exactly `(dx, dy)`; `rotate` by 90° about the origin maps `(1, 0)` to `(0, 1)` — **confirming CCW-positive**, the feature request's explicit requirement; `rotate` about a non-origin point leaves that point fixed; `scale` multiplies `ringArea` by `sx·sy`; non-uniform `scale` makes the band's width differ between a horizontal and a vertical side — the intended anisotropy, assert it rather than treat it as a bug; `reflect` flips ring orientation sign, so `runPipeline` must restore CCW (assert `ringArea > 0` after a reflect, since every downstream consumer assumes CCW); `shear` preserves area; `buffer` with positive distance grows area and with negative shrinks it; `buffer` at a distance that would collapse the ring returns an error rather than an inverted ring; `simplify` with a large tolerance reduces the point count and keeps a subset of the original points; `convexHull` is idempotent on an already-convex ring; `smooth` with `n` iterations yields the Chaikin point count; `cornerRadius(0)` is a no-op.

Pipeline-level: affine composition equals sequential application (compose `rotate`+`translate`+`scale` into one matrix, compare against applying each in turn, to 1e-9); more than `MAX_PIPELINE_STEPS` steps returns an error naming the cap; an unknown `op` returns an error; an empty step list returns the input unchanged; the pipeline transforms `interior`, `outer`, **and every cell's `ring` and `hole`** — assert a cell `hole` is transformed, which only the circle has and which is the easiest thing to forget.

- [ ] **Step 2: Run to verify failure**

Run: `npx vitest run tests/logo-transform.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement**

Open the file with the invariant comment, verbatim in substance:

```ts
/**
 * Every operation here preserves convexity, and that is load-bearing: a convex
 * ring's inward offset never self-intersects, which is the only reason this
 * module needs no polygon-boolean library. Affine maps preserve convexity; the
 * offset of a convex set is convex; Douglas-Peucker keeps a subset of a convex
 * ring's vertices; the convex hull is convex by definition; Chaikin subdivision
 * of a convex ring is convex.
 *
 * The first operation added that can produce a non-convex ring BREAKS this and
 * does require a boolean library (clipper2-js is the candidate). The convexity
 * sweep in tests/logo-transform.test.ts is the tripwire.
 */
```

Implementation notes:
- Affine steps are collected into one `Matrix` and applied in a single pass over each ring, per the spec. Walk the step list, folding consecutive affine steps and flushing at each shape step — not one matrix for the whole list, which would reorder operations across a shape step and silently change the result.
- `reflect` reverses winding. Normalize every ring back to CCW after each flush (check `ringArea` sign, reverse if negative) so the CCW invariant in `Ring`'s doc comment is never violated.
- `bufferRing` on a convex ring: offset each edge outward by `distance` and intersect consecutive offset lines, using the `join` parameter for the outer corners exactly as `stroke.ts` does. Reuse `stroke.ts`'s `joinWedge` by exporting it rather than writing a second copy — if that causes an import cycle (`stroke` → `transform`), move `joinWedge`, `offsetLine`, and `lineIntersection` down into `geometry.ts` and have both import from there. Prefer the move; `geometry.ts` is the right home for line primitives.
- `simplifyRing` is Douglas–Peucker on the closed ring, keeping at least 3 points.
- `smoothRing` is Chaikin subdivision, `iterations` passes, closed-ring variant.
- `cornerRadiusRing` replaces each vertex with a tangent arc of the given radius, clamping the radius to half the shorter adjacent edge so adjacent fillets cannot overlap.
- `convexHullRing` is Andrew's monotone chain.

- [ ] **Step 4: Verify**

Run: `npx vitest run tests/logo-transform.test.ts --coverage`
Expected: PASS, 100%.

- [ ] **Step 5: Commit**

```bash
git add site/src/lib/logo/transform.ts site/src/lib/logo/geometry.ts site/tests/logo-transform.test.ts
git commit -m "feat: add logo transformations and sequential pipeline"
```

---

### Task 7: Definition model, validation, and YAML (`src/lib/logo/definition.ts`)

**Files:**
- Create: `site/src/lib/logo/definition.ts`
- Create: `site/tests/logo-definition.test.ts`

**Interfaces:**
- Consumes: `zod`, `./catalog` (`CATALOG`, `MAX_PIPELINE_STEPS`, `findTransform`), `./stroke` (`JoinStyle`, `SideStyle`), `./transform` (`TransformStep`).
- Produces:

```ts
export const AUTHOR_MAX = 41;
export const DESCRIPTION_MAX = 149;
export const SLUG_MAX = 31;
export const SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

export interface LogoDefinition { /* exactly the spec's YAML shape, fields alphabetical */ }

export const logoDefinitionSchema: z.ZodType<LogoDefinition>;
export function parseDefinition(input: unknown): GeometryResult<LogoDefinition>;
export function renderDefinitionYaml(definition: LogoDefinition): string;
export function todayIso(now?: Date): string;   // YYYY-MM-DD, injectable for tests
```

- [ ] **Step 1: Write the failing tests**

Boundary pairs for each limit — at the cap passes, one over fails: `author` 41/42, `description` 149/150, `slug` 31/32. Slug pattern accepts `hex-mark` and `a1`; rejects `Hex Mark`, `-x`, `x-`, `x--y`, `''`, and `hex_mark`. `sideStyles.length` must equal `sides`; `vertexJoins.length` must equal `sides`, **except** that `sides: 1` requires length `0` — test both the circle case and a polygon mismatch. `sides` accepts 1 and 3-8, rejects 0, 2, 9, and 3.5. `opacity` is 0-1 inclusive, rejects 1.1. `color` matches `/^#[0-9a-f]{6}$/`. `transformations` accepts 5 and rejects 6; rejects an unknown `op`; rejects a param outside its `ParamSpec` bounds (e.g. `rotate` with `degrees: 400`); rejects an unknown param key; accepts an entry omitting an optional param.

`renderDefinitionYaml`: output parses back to the same object — but `js-yaml` is a devDependency, so parse it with `js-yaml` **in the test only** (tests run under Node and may import devDependencies) while the module itself hand-renders. Assert keys are alphabetical at every level; a description containing `:` or `#` is quoted; `date` is unquoted; an empty `vertexJoins` renders as `[]` not a dangling key; `transformations: []` likewise.

`todayIso(new Date('2026-11-30T12:00:00Z'))` is `'2026-11-30'`. Test it with a fixed date; never call it bare in an assertion.

- [ ] **Step 2-4: Run (FAIL), implement, run (PASS)**

Validate `transformations` with a `superRefine` that looks each `op` up in `CATALOG` and checks its params against that op's `ParamSpec` list — bounds, enum membership, and no unknown keys. This is the single place the catalog's declared thresholds become enforcement; a param bound that exists in `catalog.ts` and is not checked here is a silent hole.

Hand-render YAML following `scripts/lib/photo-yaml.ts`'s write path (`renderObject`, `renderObjectsBlock`, and the comment at line 84 on why a `js-yaml` round-trip is avoided). Quote a string when it is empty or contains any of `:#'"` or leading/trailing whitespace, or when it would otherwise parse as a number or boolean.

- [ ] **Step 5: Commit**

```bash
git add site/src/lib/logo/definition.ts site/tests/logo-definition.test.ts
git commit -m "feat: add logo definition schema and YAML rendering"
```

---

### Task 8: SVG serializer (`src/lib/logo/render-svg.ts`)

**Files:**
- Create: `site/src/lib/logo/render-svg.ts`
- Create: `site/tests/logo-render-svg.test.ts`

**Interfaces:**
- Consumes: `./geometry` (`Point`, `Ring`), `./stroke` (`LogoGeometry`), `./definition` (`LogoDefinition`).
- Produces:

```ts
export interface RenderOptions {
  canvas: { color: string; opacity: number; size: number };
  definition: LogoDefinition;
  dissolveBand: boolean;
  interior: { color: string; opacity: number };
}
export function renderSvg(geometry: LogoGeometry, options: RenderOptions): string;
export function escapeXml(text: string): string;
```

- [ ] **Step 1: Write the failing tests**

- **Contains no `stroke` attribute at all.** `expect(svg).not.toMatch(/stroke/)`. This is the design's central claim made executable.
- Draw order is exterior, interior, then cells in index order: assert the `fill` colors appear in that sequence.
- The exterior is the canvas rect with `outer` as a hole, expressed as one path with `fill-rule="evenodd"` — assert both subpaths are present and the rect covers `0 0 size size`.
- `viewBox` is `0 0 size size`; y is flipped, so a geometry point at `y = +400` (above centre, y-up) renders at SVG `y = size/2 - 400`.
- `<title>` is the slug and `<desc>` the description, both escaped.
- `<metadata>` holds the definition YAML with `&`, `<`, `>` escaped; assert a description containing `<b>&` survives as `&lt;b&gt;&amp;`.
- `dissolveBand: true` emits one band path with `interior` as a hole and side 0's style, and exactly as many fewer paths as there were cells.
- A cell with a `hole` (the circle) renders as one path with two subpaths.
- `opacity` becomes `fill-opacity`, and an opacity of 0 still renders the attribute rather than omitting it.

- [ ] **Step 2-4: Run (FAIL), implement, run (PASS)**

Numbers in path data need rounding — emit at most 3 decimals and strip a trailing `.000`, so output is stable and diffable. Assert that: a point at `x = 1/3` renders as `0.333`.

- [ ] **Step 5: Commit**

```bash
git add site/src/lib/logo/render-svg.ts site/tests/logo-render-svg.test.ts
git commit -m "feat: render logo geometry to SVG"
```

---

### Task 9: Canvas serializer (`src/lib/logo/render-canvas.ts`)

**Files:**
- Create: `site/src/lib/logo/render-canvas.ts`
- Create: `site/tests/logo-render-canvas.test.ts`

**Interfaces:**
- Consumes: `./geometry`, `./stroke` (`LogoGeometry`), `./render-svg` (`RenderOptions` — re-export rather than redeclare, so the two serializers cannot drift).
- Produces:

```ts
export interface CanvasTarget { height: number; width: number }
export function drawLogo(
  context: CanvasRenderingContext2D, geometry: LogoGeometry,
  options: RenderOptions, target: CanvasTarget,
): void;
```

Taking the context as a parameter is what makes this testable with no real canvas, and taking `target` separately is what lets one geometry serve both square PNGs and the one letterboxed tile.

- [ ] **Step 1: Write the failing tests**

Build a recording fake 2D context: an object capturing `fillStyle` assignments and a call log for `beginPath`, `moveTo`, `lineTo`, `closePath`, `fill`, `save`, `restore`, `translate`, `scale`, `fillRect`. Type it as `unknown as CanvasRenderingContext2D` at the call site.

Assert: scale is `targetPx / size`; the y-flip matches `render-svg` — **render the same geometry through both serializers and assert the first `lineTo` matches the first path coordinate**, which is the real guarantee that preview and export agree; draw order matches SVG's; `globalAlpha` or an `rgba` fill carries opacity; a cell with a `hole` emits two subpaths in one `fill`; `dissolveBand` collapses the cells.

**`mstile-310x150` letterboxing** is its own test: with `target = { height: 150, width: 310 }`, the scale uses the smaller dimension (150/size), the content is centred horizontally, and the canvas background color fills the full 310×150 first.

- [ ] **Step 2-4: Run (FAIL), implement, run (PASS)**

Share the ring-to-subpath walk with `render-svg` by extracting it into a small exported helper in one of the two modules rather than writing it twice — the cross-serializer test above is only meaningful if they genuinely agree.

- [ ] **Step 5: Commit**

```bash
git add site/src/lib/logo/render-canvas.ts site/tests/logo-render-canvas.test.ts
git commit -m "feat: render logo geometry to a canvas context"
```

---

### Task 10: Binary containers (`src/lib/logo/binary.ts`)

Pure functions over `Uint8Array`, no DOM. CRC32 is shared by the PNG chunk writer and the ZIP entry writer, which is why hand-rolling the ZIP costs so little.

**Files:**
- Create: `site/src/lib/logo/binary.ts`
- Create: `site/tests/logo-binary.test.ts`

**Interfaces:**
- Consumes: nothing.
- Produces:

```ts
export interface ZipEntry { bytes: Uint8Array; path: string }
export interface IcoImage { bytes: Uint8Array; size: number }   // bytes are a PNG
export interface PngTextEntry { keyword: string; text: string }

export function crc32(bytes: Uint8Array): number;
export function buildIco(images: IcoImage[]): Uint8Array;
export function buildZip(entries: ZipEntry[], now: Date): Uint8Array;
export function insertPngText(png: Uint8Array, entries: PngTextEntry[]): Uint8Array;
```

`buildZip` takes `now` explicitly: a DOS timestamp from a bare `new Date()` makes the output non-deterministic and the test flaky.

- [ ] **Step 1: Write the failing tests**

Known-value fixtures first, because these formats are unforgiving:

```ts
it('computes the standard CRC32 check value', () => {
  // The IEEE 802.3 check value for "123456789", the standard conformance vector.
  expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
});
```

`buildIco`: `ICONDIR` is `00 00 01 00` then the little-endian image count; each 16-byte `ICONDIRENTRY` has width and height bytes (`0` meaning 256), `colorCount: 0`, `planes: 1`, `bitCount: 32`, then little-endian byte length and offset; the first offset equals `6 + 16 * count`; offsets are contiguous and the payloads come back byte-identical. Test with three sizes (16, 32, 48) to catch an offset accumulated wrong, and assert an empty image list is rejected.

`insertPngText`: build a minimal valid PNG fixture by hand (signature, `IHDR`, `IDAT`, `IEND`) and assert the spliced chunk lands **after `IHDR` and before `IDAT`**, that `IHDR` and `IDAT` bytes are untouched, that the new chunk's length and CRC are correct, that its payload is `keyword\0text`, and that the signature is preserved. Assert a keyword longer than 79 bytes (the PNG limit) is rejected.

`buildZip`: local header signature `PK\x03\x04` at offset 0; central directory signature `PK\x01\x02`; EOCD signature `PK\x05\x06`; method 0 in both headers; the EOCD's entry count and central-directory offset are right; each entry's CRC matches `crc32` of its own bytes; a path with a subdirectory (`favicon/favicon.ico`) round-trips with forward slashes; compressed size equals uncompressed size. Verify the archive is genuinely valid by unzipping it in the test — Node's `zlib` cannot read ZIP containers, so instead assert the byte layout precisely and add one end-to-end check that the central-directory entry's local-header offset actually points at a `PK\x03\x04` signature. That catches the realistic class of bug.

- [ ] **Step 2-4: Run (FAIL), implement, run (PASS)**

Build the CRC table lazily once at module scope. Use a `DataView` for all multi-byte writes with explicit little-endian for ZIP and ICO and **big-endian for PNG chunk lengths and CRCs** — mixing those up is the likeliest bug here, and the fixtures above catch it.

No ZIP64 and no data descriptors: everything is in memory so sizes and CRCs are known before the header is written.

- [ ] **Step 5: Commit**

```bash
git add site/src/lib/logo/binary.ts site/tests/logo-binary.test.ts
git commit -m "feat: add CRC32, PNG tEXt, ICO, and ZIP writers"
```

---

### Task 11: Export package assembly (`src/lib/logo/package.ts`)

**Files:**
- Create: `site/src/lib/logo/package.ts`
- Create: `site/tests/logo-package.test.ts`

**Interfaces:**
- Consumes: `./binary`, `./definition`, `./render-canvas`, `./render-svg`, `./stroke` (`LogoGeometry`).
- Produces:

```ts
export interface RasterTarget { height: number; name: string; width: number }
export type Rasterize = (target: RasterTarget) => Promise<Uint8Array>;   // injected: PNG bytes

export const FAVICON_TARGETS: RasterTarget[];   // 20 entries
export const ICO_SIZES: readonly number[];      // [16, 32, 48]
export const PNG_SIZES: readonly number[];      // [256, 512, 1024]

export function faviconLinksHtml(): string;
export function packagePaths(slug: string): string[];
export async function buildPackage(
  geometry: LogoGeometry, options: RenderOptions, rasterize: Rasterize, now: Date,
): Promise<Uint8Array>;
```

`rasterize` is injected because real rasterization needs a real canvas, which happy-dom lacks. Task 13 supplies the browser implementation (`OffscreenCanvas`/`<canvas>` + `toBlob`); tests supply a fake returning a PNG fixture. This keeps `package.ts` fully testable and is the same separation `resume-pdf.ts` uses for its builder.

- [ ] **Step 1: Write the failing tests**

The manifest is the spec's contract, so assert it exactly:

```ts
it('emits 20 favicon PNGs plus the ico', () => {
  expect(FAVICON_TARGETS).toHaveLength(20);
  const names = FAVICON_TARGETS.map((t) => t.name);
  expect(names.filter((n) => n.startsWith('favicon-'))).toHaveLength(6);
  expect(names.filter((n) => n.startsWith('apple-touch-icon-'))).toHaveLength(10);
  expect(names.filter((n) => n.startsWith('mstile-'))).toHaveLength(4);
});
```

Name the exact expected sets from the spec's table so a typo'd size fails: `favicon-{16x16,32x32,64x64,96x96,180x180,196x196}`, `apple-touch-icon-{57,60,72,76,114,120,144,152,167,180}` squared, `mstile-{70x70,270x270,310x310,310x150}`. Assert `mstile-310x150` is the only non-square target.

`packagePaths('hex-mark')` returns the spec's tree: `favicon/` holding 20 PNGs + `favicon.ico` + `favicon-links.html`, `png/hex-mark-{256,512,1024}.png`, `svg/hex-mark.svg`, `hex-mark.yaml` — 26 paths total. Assert no path contains a backslash or `..`, and that every path is prefixed-correctly.

`buildPackage`: the returned bytes start with `PK\x03\x04`; `rasterize` is called once per distinct raster (23 = 20 favicon + 3 png) and never twice for the same target; each PNG in the archive carries the `tEXt` keywords `Author`, `Creation Time`, `Description`, `Software`, `Title`; `favicon.ico` contains exactly 3 images; the YAML entry matches `renderDefinitionYaml`; the SVG entry matches `renderSvg`; `now` drives both the ZIP timestamps and the definition's `date`, asserted with a fixed date.

`faviconLinksHtml` contains a `<link rel="icon">` for each `favicon-*.png`, `apple-touch-icon` links, and the two `msapplication` meta tags — and **no** reference to `browserconfig.xml` or `site.webmanifest`, which the spec excludes.

- [ ] **Step 2-4: Run (FAIL), implement, run (PASS)**

Rasterize once per size and reuse the bytes for the ICO rather than rasterizing 16/32/48 twice — the ICO sizes are a subset of the favicon sizes for 16 and 32, but **48 is not in the favicon set**, so it needs its own rasterize call. Assert the call count accordingly (23 + 1 = 24). Recount this when implementing rather than trusting the number here.

- [ ] **Step 5: Commit**

```bash
git add site/src/lib/logo/package.ts site/tests/logo-package.test.ts
git commit -m "feat: assemble the logo export ZIP"
```

---

### Task 12: Widget panel markup (`src/pages/widgets.astro`)

**Files:**
- Modify: `site/src/pages/widgets.astro` — add a second `WidgetPanel` block after the existing one (which ends at line 89) and the templates it needs.

**Interfaces:**
- Consumes: `CATALOG` from `../lib/logo/catalog` — the operation list is rendered from data at build time, not hard-coded in markup.
- Produces: the DOM ids and `data-` attributes Task 13 binds to. **Define them here and list them in the task body**, because Task 13's guard checks for exactly these.

- [ ] **Step 1: Add the panel**

Four steps with a pinned preview, per the spec's "Interface" mock-up. The element contract:

- `#logo-steps` with `[data-logo-step="1".."4"]` sections and `[data-logo-nav="back"|"next"]`.
- Step 1: `#logo-sides` (a `<select>` of circle + 3-8).
- Step 2: `#logo-canvas-color`, `#logo-canvas-opacity`, `#logo-interior-color`, `#logo-interior-opacity`, `#logo-side-rows` (filled from `#logo-side-row-template`), `#logo-uniform-sides` and `#logo-uniform-joins` toggles.
- Step 3: `#logo-catalog` (rendered from `CATALOG`, grouped by `group` with a heading per group and a docs link per operation), `#logo-pipeline`, `#logo-param-form` (filled from `#logo-param-template`), `#logo-dissolve-band`, `#logo-step-count`.
- Step 4: `#logo-author`, `#logo-description`, `#logo-slug`, `#logo-manifest`, `#logo-download`, `#logo-message`.
- Preview: `#logo-preview` (a `<canvas>`), plus `#logo-curve-resolution` (the quality slider).

Templates follow the `#account-row-template` precedent. **A `<tr>` in a `<template>` needs the `<table><tbody>` wrapper** — the comment at `widgets.astro:91-95` explains why; if any new template holds a table row, wrap it the same way and keep a pointer to that comment. The side-style rows are better as a `<div>` grid than a table, which avoids the problem entirely — prefer that.

Render the catalog server-side with `{CATALOG.map(...)}` so the operation list, its grouping, its summaries, and its docs links come from `catalog.ts` with no duplication. Parameter controls are built client-side in Task 13 from the same `ParamSpec` data, since they appear on selection.

Set `hidden` on the define-logo panel, matching how `widgets.astro` hides non-first panels (the balance-accounts panel is visible by default because it is `WIDGETS[0]`): `<WidgetPanel widgetId="define-logo" hidden />`.

- [ ] **Step 2: Verify the build**

Run: `npx astro check && npx astro build`
Expected: no errors. The `WidgetPanel` for `define-logo` now resolves against the registry entry added in Task 1.

- [ ] **Step 3: Commit**

```bash
git add site/src/pages/widgets.astro
git commit -m "feat: add the Define a Logo widget panel markup"
```

---

### Task 13: Client wiring (`src/scripts/widget-define-logo.ts`)

DOM wiring only. Every computation lives in `src/lib/logo/`, already tested.

**Files:**
- Create: `site/src/scripts/widget-define-logo.ts`
- Modify: `site/src/scripts/widgets-client.ts` — call `initDefineLogo()`.
- Create: `site/tests/widget-define-logo.test.ts`

**Interfaces:**
- Consumes: every `src/lib/logo/` module.
- Produces: `initDefineLogo(): void`, guarding on its required elements and returning silently when the markup is absent — the same shape as `initBalanceAccounts()`.

- [ ] **Step 1: Write the failing tests**

`// @vitest-environment happy-dom`, mirroring `tests/resume-pdf-button.test.ts`. Render the panel markup the test needs (as `tests/widgets-client.test.ts` does for balance-accounts) and assert:

- Changing `#logo-sides` to `6` renders 6 side-style rows and 6 join controls; choosing circle renders 1 side row and **0** join controls.
- Selecting a catalog operation renders one control per `ParamSpec`: `kind: 'enum'` becomes a `<select>` pre-populated from `options`; numeric kinds become inputs carrying `min`, `max`, and `step` from the spec; required params are marked and optional ones are collapsed. **This is the feature request's "intelligent enough" requirement — assert the attributes, not just that a control exists.**
- Adding a step appends to `#logo-pipeline`; the add control is disabled at 5 steps.
- `#logo-dissolve-band` is only enabled when the pipeline has a shape op and some side opacity is below 1.
- An invalid slug shows a message and leaves `#logo-download` disabled; a valid one enables it.
- Clicking `#logo-download` calls `buildPackage` and triggers a download: spy on `URL.createObjectURL` and the anchor's `click`, as `resume-pdf-button.test.ts` does. **happy-dom has no canvas**, so stub `HTMLCanvasElement.prototype.getContext` to return the recording fake from Task 9 and stub the rasterizer; assert `buildPackage` received the geometry and that a `.zip` filename was set from the slug.
- A width above the ceiling surfaces `castStroke`'s error message in `#logo-message` instead of throwing.

- [ ] **Step 2-4: Run (FAIL), implement, run (PASS)**

The browser `rasterize` implementation: draw with `drawLogo` into a canvas sized to the target, then `toBlob('image/png')` → `arrayBuffer()` → `Uint8Array`, then `insertPngText`. Keep it a small named function so the test can replace it.

Preview rendering reuses `drawLogo` against the real `#logo-preview` canvas, so what is previewed is what is exported.

Add `initDefineLogo()` to `widgets-client.ts` beside `initBalanceAccounts()`.

- [ ] **Step 5: Commit**

```bash
git add site/src/scripts/widget-define-logo.ts site/src/scripts/widgets-client.ts site/tests/widget-define-logo.test.ts
git commit -m "feat: wire up the Define a Logo widget"
```

---

### Task 14: Documentation and final gate

**Files:**
- Modify: `site/USER_GUIDE.md:52` — the Widgets section's contents list gains Define a Logo.
- Modify: `site/USER_GUIDE.md:62-64` — the add-a-widget recipe. It currently points at the registry's old home and the single client script; correct it for `src/lib/widgets.ts` and the per-widget `widget-*.ts` split.
- Modify: `site/USER_GUIDE.md:171` — the known-gaps list. Its "Widgets, phase 2" entry covers only balance-accounts priority weighting; add what this widget deliberately left out (boolean operations and the non-convex shapes they unlock; re-importing a definition file).
- Modify: `README.md:8` — names the four spaces; mention the second widget if the line enumerates widget contents.
- Modify: `site/CLAUDE.md` — the "Widgets are registry-driven" bullet names the registry's location implicitly; make sure it still reads true after the move.

- [ ] **Step 1: Verify the line numbers**

Read each cited line before editing; earlier tasks may have shifted them. Fix the plan's reference if it moved rather than editing the wrong line.

- [ ] **Step 2: Update the docs**

- [ ] **Step 3: Full gate**

Run: `npm test` (full suite, 100% per-file) then `npx astro check` then `npx astro build`
Expected: all PASS. If any `src/lib/logo/` file is below 100%, add the missing test — do not add a `v8 ignore`; nothing in this plan qualifies for one.

- [ ] **Step 4: Manual smoke test**

Run `astro dev --background`, open `/widgets`, expand Define a Logo, build a hexagon with mixed side widths and a `rotate` + `buffer` pipeline, and download the ZIP. Confirm: the ZIP opens, the SVG renders in a browser, `favicon.ico` shows three sizes, and the YAML round-trips. **The per-side widths must be visibly unequal in the SVG** — that is the one thing the unit tests assert structurally but cannot confirm visually, and it is the claim the whole casting design rests on.

- [ ] **Step 5: Commit**

```bash
git add site/USER_GUIDE.md README.md site/CLAUDE.md
git commit -m "docs: document the Define a Logo widget"
```

---

## Self-Review Notes

**Spec coverage.** Walked every `##` section of the spec against the task list. Coordinate system → Task 3. Geometry model → Tasks 3-4. Stroke-to-path casting, including unequal-width joins and all three validation rules → Task 4. Curve resolution → Task 3 (`arcSegments`), consumed in 4, 6, and 13's slider. Transformation catalog → Task 5; pipeline semantics → Task 6; the dissolve toggle → Tasks 8, 9, and 13. Logo definition file and its validation → Task 7. Rendering → Tasks 8-9. Export package → Tasks 10-11. Interface → Tasks 12-13. Module layout → the file headers throughout. Testing → folded into each task. Documentation → Task 14. Existing-code cleanup → Tasks 1-2. The four resolved open questions need no task: no-Rust and no-booleans are absences, the dropped rotation step is realized by `rotate` being a catalog entry only, and the casting decision is Task 4's whole subject.

**Corrections made against the spec.** Two:
1. The spec places the `WIDGETS` assertions in `tests/balance-accounts.test.ts`; they are in `tests/balance-accounts-currency.test.ts:122-180`. Task 1 carries the right path and flags the discrepancy.
2. The spec's module layout implies `joinWedge` lives only in `stroke.ts`, but `transform.ts`'s `buffer` needs the same join geometry. Task 6 resolves it by moving the line primitives down into `geometry.ts` rather than duplicating them or creating a `stroke` → `transform` cycle.

**Type consistency.** `GeometryResult<T>` is defined once in Task 3 and is the error convention for every later module. `RenderOptions` is defined in Task 8 and re-exported by Task 9 rather than redeclared. `LogoGeometry`, `Cell`, `SideStyle`, and `JoinStyle` originate in Task 4 and are imported by 6, 8, 9, and 11. `TransformStep` originates in Task 6 and is consumed by Task 7's schema. `RasterTarget`/`Rasterize` originate in Task 11 and are satisfied by Task 13. No name appears in two tasks with two spellings.

**Known risk.** Task 11's rasterize call count (23 or 24) is asserted from a recount of the favicon and ICO size sets, where 16 and 32 overlap but 48 does not. Recount while implementing; the plan says so rather than pretending the number is settled.
