# Define a Logo Widget — Design

## Goal

Add a second widget to the Widgets space, "Define a Logo", that lets a visitor
define a logo from a regular polygon (or circle) with per-side styling, run it
through a sequence of up to five geometric transformations, and download the
result as a single ZIP containing SVG, PNG at three sizes, a full favicon set,
and a YAML definition file.

Everything runs in the browser. The site is static Astro with no adapter, so
there is no server to rasterize on, no server to zip on, and no server to run a
native binary on.

## Resolved open questions

The feature request left four things open. All four are closed, with reasons,
because each one determines the shape of the code.

### Rust is not used

The request asked whether [georust/geos](https://github.com/georust/geos) might
earn Rust a place here. It does not, for four independent reasons:

- The `geos` crate binds to C++ libGEOS. Targeting wasm means compiling libGEOS
  to wasm first. The pure-Rust `geo` crate would be the viable choice, not the
  one linked.
- The transform math this widget actually needs is 2D affine on at most eight
  vertices plus ring offsetting — a small pure module, not a workload that
  rewards a native language.
- `vitest.config.ts` sets `thresholds: { 100: true, perFile: true }` over
  `scripts/**/*.ts` and `src/**/*.ts`. Rust is invisible to the v8 coverage
  provider, so a wasm core would need a second, parallel test story to keep the
  gate meaningful.
- The ICO container, PNG `tEXt` chunks, ZIP writing, and canvas rasterization
  are browser-side TypeScript no matter what the geometry is written in. Rust
  would shrink the smallest part of the problem and add a wasm-bindgen step to
  the Vite pipeline.

`scripts/lib/private-geometry.ts` is the precedent: it hand-rolls WKT polygon
parsing and point-in-polygon in plain TypeScript rather than taking a GIS
dependency. This follows it.

If Rust exposure is wanted, a native CLI for the photo/EXIF pipeline is the
better candidate — heavy compute, no browser constraint, no coverage gate.

### Per-side styling is cast into geometry before transformation

The feature request grants color, transparency, and line width **per side** and
join style **per vertex**. Carrying that through a transformation pipeline as a
topological property is fragile: "side 3's color" only means something while the
shape still has a side 3, and `simplify`, `buffer`, and `convexHull` all change
the vertex count.

Instead, the styled shape is **cast via stroke-to-path** (the operation Inkscape
calls "Stroke to Path", Skia calls `getFillPath`, and Clipper calls
`InflatePaths`) into filled polygons before any transformation runs. Styling
then rides along as a **per-feature attribute** — "this polygon's fill" — which
survives arbitrary coordinate changes. Transformations become safe by
construction rather than by restriction.

A second consequence makes this mandatory rather than merely convenient: **SVG
cannot express per-side stroke widths.** One `<path>` carries one
`stroke-width`. Casting to filled polygons is the only way the per-side
definition is representable in SVG at all, and it means SVG, PNG, and ICO all
derive from identical geometry with no stroke-scaling ambiguity — which matters
most at the 16px favicon size.

### The standalone rotation step is dropped

The request listed "set rotation" as definition step 2 and also asked for a
transformation catalog, which would contain `rotate`. That is the same operation
specified twice. Rotation exists only as a catalog entry. The definition has no
top-level rotation field.

### The catalog is affine plus convex-safe GIS operations

Ten operations in two groups, listed in "Transformation catalog" below. No
polygon-boolean dependency is needed, because **convexity is an invariant of the
whole pipeline**:

- every regular polygon and the circle is convex;
- affine maps preserve convexity;
- the offset of a convex set is convex;
- Douglas–Peucker keeps a subset of a convex ring's vertices, so it stays convex;
- the convex hull is convex by definition;
- Chaikin subdivision of a convex ring is convex.

Because every ring stays convex, offsetting never self-intersects, so it needs
no boolean repair. This is load-bearing and must be stated in `transform.ts`:
the first operation added that can produce a non-convex ring breaks it and does
require a boolean library (`clipper2-js` would be the candidate).

Boolean operations — union, difference, intersection against a second shape,
which would unlock stars, rings, and cutouts — were considered and deliberately
excluded. They break the invariant and polygon-boolean degeneracies are hard to
drive to 100% branch coverage.

## Context

- `site/src/pages/widgets.astro` lists `WIDGETS` as collapsible cards, then
  renders one `WidgetPanel` per widget. `src/components/WidgetPanel.astro`
  throws at build time on an id absent from `WIDGETS` (`WidgetPanel.astro:16`),
  so a typo fails the build rather than shipping a panel with no heading.
- `Widget` and `WIDGETS` currently live in `src/lib/balance-accounts.ts:19-50` —
  the registry is inside the file named after widget #1, and both `.astro` files
  import it from there.
- `src/scripts/widgets-client.ts` (145 lines) holds both the panel-switching
  logic (`selectWidget`, lines 36-46) and the whole of the balance-accounts
  behaviour, under one big `if (…)` guard over eight required elements.
- `src/scripts/resume-pdf.ts` is the precedent for generating a binary file
  client-side: a pure exported builder (`buildPdf(data): jsPDF`, line 33) with
  the DOM wiring below it at module scope (line 100+). `tests/resume-pdf.test.ts`
  unit-tests the builder under `// @vitest-environment happy-dom`;
  `tests/resume-pdf-button.test.ts` covers the wiring separately.
- `vitest.config.ts` enforces `thresholds: { 100: true, perFile: true }` over
  `scripts/**/*.ts` and `src/**/*.ts`. The global `environment` is `node`; DOM
  tests opt in per file with a `// @vitest-environment happy-dom` docblock.
- `site/CLAUDE.md` records two conventions this must follow: object and schema
  fields are ordered **alphabetically**, and widgets are **registry-driven**.
- Available dependencies: `zod` (runtime validation, already used by
  `src/content/schema.ts`), `tailwindcss`, `astro`, `jspdf`. `sharp`,
  `js-yaml`, and `exifr` are **devDependencies** used by the Node CLI only and
  are not available to browser code. There is no ZIP library and no canvas
  library. **This design adds no dependencies.**

## Existing-code cleanup in scope

Adding widget #2 makes two current arrangements untenable. Both are mechanical.

**Extract the registry.** Move `Widget` and `WIDGETS` from
`src/lib/balance-accounts.ts` into a new `src/lib/widgets.ts`. Update the
imports in `widgets.astro:4` and `WidgetPanel.astro:2`, and the corresponding
assertions in `tests/balance-accounts.test.ts`. `balance-accounts.ts` keeps only
its money and distribution logic.

**Split the client script.** `src/scripts/widgets-client.ts` keeps panel
switching and calls one init function per widget; the balance-accounts body
moves to `src/scripts/widget-balance-accounts.ts` as an exported
`initBalanceAccounts()`. The new widget is `src/scripts/widget-define-logo.ts`
exporting `initDefineLogo()`. Without this, one file holds two full widgets.

No other refactoring is in scope.

## Coordinate system

Geometry is computed in **user units on a square canvas of size `S`, origin at
the canvas centre, y-axis up** (the mathematical convention, so that
counter-clockwise is positive as the feature request requires). The y-flip to
screen coordinates happens once, in each renderer.

Default `S` is 1024. The base shape's default circumradius is `0.4 * S`.

### Vertex and side numbering

For `n` sides, vertex `k` sits at angle `a(k)`, measured counter-clockwise from
the positive x-axis:

```
odd  n:  a(k) = 90°                + k * 360°/n     vertex 0 at 12 o'clock
even n:  a(k) = 90° - 180°/n       + k * 360°/n     side 0 horizontal on top
```

Worked checks, both required as tests:

- `n = 3` → vertices at 90°, 210°, 330°. Vertex 0 is top-centre.
- `n = 4` → vertices at 45°, 135°, 225°, 315°. Side 0 runs 45°→135°, the top
  horizontal side.
- `n = 6` → vertices at 60°, 120°, 180°, 240°, 300°, 0°. Side 0 runs 60°→120°,
  the top horizontal side.

**Side `i`** runs from vertex `i` to vertex `i+1` (mod `n`). **Vertex `j`** is
therefore the joint between side `j-1` and side `j`, and its join style governs
that joint.

The outward normal of side `i`, for counter-clockwise vertices in a y-up frame,
is `normalize(dy, -dx)` where `(dx, dy) = v[i+1] - v[i]`. Check: for `n = 4`,
side 0 gives `(dx, dy) = (-1.414, 0)` and so a normal of `(0, 1)` — up, which is
outward for the top side.

`sides: 1` means a circle: one side, zero vertices, no joins.
`sides: 2` is invalid and needs an explicit guard. Valid values are `1` and
`3`–`8`.

## Geometry model

```ts
interface Ring {
  // Closed, counter-clockwise, first point not repeated.
  points: Point[];
}

interface Cell {
  // Only the circle populates `hole`: its single cell is an annulus.
  hole?: Ring;
  ring: Ring;
  style: SideStyle;
}

interface LogoGeometry {
  interior: Ring;      // inner boundary of the band = the shape interior
  outer: Ring;         // outer boundary of the band
  strokeCells: Cell[]; // one per side, index-aligned, each carrying its style
}
```

The **exterior** background is not part of this model. It is derived at render
time as the canvas rectangle with `outer` as a hole, so it is always correct
after a transformation instead of needing to be transformed itself.

Render order: exterior, then `interior`, then `strokeCells` in index order.

## Stroke-to-path casting (`stroke.ts`)

Given the base ring and per-side widths, build two rings and `n` cells.

**Outer ring** — for each side, its centreline offset outward by `w[i]/2`;
consecutive outer offsets joined by the join geometry at the shared vertex.

**Inner ring** — the same, offset inward. **Join style applies to the outer side
only**; on the inner side the two offset lines always converge for a convex
polygon, so the miter intersection is used unconditionally. This matches
standard stroking behaviour and removes a whole class of cases.

**Cells** — the band is cut at each joint along the ray from the vertex
bisecting the two adjacent outward normals, `normalize(n[j-1] + n[j])`. Cell `i`
is bounded by side `i`'s outer offset between its two cut rays, across to the
inner offset, back along it, and closed — including the half of each join wedge
on its side of the cut. Adjacent cells share these cut edges exactly, so an
untransformed band has no seams.

### Joins with unequal widths

Let the joint at vertex `j` be between widths `wa = w[j-1]` and `wb = w[j]`,
with `θ` the angle between the outward normals `n[j-1]` and `n[j]`. The outer
corner points sit at `V + (wa/2)·n[j-1]` and `V + (wb/2)·n[j]` — **different
distances from the vertex** when the widths differ.

- **Miter** — the two outer offset *lines* still intersect when the widths
  differ; the miter point is simply asymmetric, pulled toward the wider side.
  Exact, no special case. Subject to the miter limit below.
- **Bevel** — the straight chord between the two outer corner points. Exact.
- **Round** — no constant-radius arc can touch both corner points. The exact
  generalization is an arc of **linearly varying radius**, an Archimedean spiral
  segment:

  ```
  r(φ) = wa/2 + (φ/θ) · (wb/2 - wa/2),    φ ∈ [0, θ]
  ```

  This needs no special-casing and degenerates correctly in both directions,
  which is why it is preferred over a Bézier blend:

  - `wa == wb` → `r` is constant → a circular arc, the classic round join;
  - one segment → a single chord → a bevel.

**Miter limit** is the standard ratio of miter length to stroke width; past the
limit the join falls back to bevel. Default 4, matching SVG's
`stroke-miterlimit`.

### Validation

Three rules, none optional:

1. **Width ceiling.** A side width above roughly twice the inradius makes the
   inner ring self-intersect. The UI clamps; `stroke.ts` returns an error result
   rather than emitting bad geometry, and that error path needs a test.
2. **Side count.** `1`, or `3`–`8`. `2` and `0` are rejected.
3. **Miter limit.** As above.

## Curve resolution

A **single global** `curveResolution`, expressed as a **maximum chord error
tolerance in user units** (a flatness tolerance). Not per-vertex: it also
governs circle flattening, Chaikin smoothing, corner fillets, and buffer
end-caps, and one consistent polygon density across every artifact in the ZIP is
the point. Per-vertex resolution would let one file hold a 64-segment corner
beside a 4-segment one for no expressive gain.

Segment count for an arc of radius `r` over angle `θ`, with tolerance `tol`:

```
segments = max(1, ceil( θ / (2 · acos(1 - min(tol, r) / r)) ))
```

The `min(tol, r)` guard keeps `acos` in domain when the tolerance exceeds the
radius; a large tolerance then yields one segment, which is how round joins
collapse to bevels. The UI presents this as a quality slider mapped to
tolerance, defaulting to `0.25` user units.

## Transformation catalog (`catalog.ts`)

The catalog is **data**, and the UI renders itself from it. Adding an operation
is one entry plus one implementation, with no UI change — the same registry
discipline as `WIDGETS`.

```ts
interface ParamSpec {
  default: number | string;
  kind: 'angle' | 'enum' | 'integer' | 'length' | 'ratio';
  label: string;
  max?: number;
  min?: number;
  name: string;
  options?: string[]; // kind 'enum' → a <select>, pre-populated
  required: boolean;
  step?: number;
}

interface TransformSpec {
  docsUrl: string;
  group: 'affine' | 'shape';
  id: string;
  name: string;
  params: ParamSpec[];
  summary: string;
}
```

`kind` selects the control, `min`/`max`/`step` become its thresholds, and
`options` pre-populates enumerations — which is what the feature request asked
for by "intelligent enough such that the user interface displays compatible
widgets with any appropriate thresholds applied or enumeration-like options
pre-populated".

| Group  | Operation      | Parameters                                     |
| ------ | -------------- | ---------------------------------------------- |
| affine | `translate`    | `dx`, `dy`                                     |
| affine | `rotate`       | `degrees` (CCW positive), `originX`, `originY`  |
| affine | `scale`        | `sx`, `sy`, `originX`, `originY`                |
| affine | `reflect`      | `axis` (`x` \| `y` \| `line`), `degrees`        |
| affine | `shear`        | `ax`, `ay`                                     |
| shape  | `buffer`       | `distance` (signed), `join`                     |
| shape  | `simplify`     | `tolerance`                                     |
| shape  | `convexHull`   | —                                              |
| shape  | `smooth`       | `iterations`                                    |
| shape  | `cornerRadius` | `radius`                                        |

`docsUrl` points at the authoritative reference per operation — MDN's
`transform` / `transform-function` pages for the affine group, and the
Shapely/GEOS or Wikipedia reference for `buffer`, `simplify` (Douglas–Peucker),
`convexHull` (Andrew's monotone chain), and `smooth` (Chaikin).

### Pipeline semantics

Up to five steps, each applied to the result of the previous one. The pipeline
runs **after** casting, on `interior`, `outer`, and each cell's ring (and hole).
A non-uniform `scale` therefore makes strokes genuinely anisotropic — the
"stroke to path, then scale" behaviour — which is intended.

Affine steps compose into one 3×3 matrix and are applied in a single pass; shape
steps are applied per ring in sequence.

### Seams and the dissolve toggle

`buffer` and `simplify` applied per cell can make adjacent cells overlap or gap
along their shared cut edges. With opaque side colors this is invisible under a
fixed render order; with **translucent** side colors the overlap double-darkens
the seam.

The fix is a **dissolve band** toggle: when set, the band renders as a single
feature — `outer` with `interior` as its hole — using side 0's style, instead of
`n` cells. It is only offered when the pipeline contains a shape operation and
any side alpha is below 1. This needs no boolean operation: the dissolved band
is exactly the two rings the cast already produced.

## Logo definition file

Fields alphabetical at every level, per `site/CLAUDE.md`.

```yaml
author: Zack Miller
date: 2026-11-30
definition:
  canvas:
    color: '#ffffff'
    opacity: 1
    size: 1024
  curveResolution: 0.25
  dissolveBand: false
  interior:
    color: '#1e293b'
    opacity: 1
  shape:
    circumradius: 409.6
    sideStyles:
      - color: '#0f172a'
        opacity: 1
        width: 24
      # ... one per side
    sides: 6
    vertexJoins:
      - miter
      # ... one per vertex; empty when sides == 1
  transformations:
    - op: rotate
      params: { degrees: 30, originX: 0, originY: 0 }
    - op: buffer
      params: { distance: 8, join: round }
description: A six-sided mark with a buffered band.
slug: hex-mark
```

### Validation (`definition.ts`, zod)

- `author` — string, ≤ 41 characters.
- `date` — `YYYY-MM-DD`, populated automatically at download time, not entered.
- `description` — string, ≤ 149 characters.
- `slug` — string, ≤ 31 characters, **and matching `/^[a-z0-9]+(-[a-z0-9]+)*$/`**.
  The length cap from the feature request is not sufficient on its own: the slug
  names files inside the ZIP, so it needs a kebab-case pattern to be a safe
  filename.
- `sideStyles` — length exactly `sides`. `vertexJoins` — length exactly `sides`,
  or `0` when `sides == 1`.
- `transformations` — at most 5 entries; each `op` must exist in the catalog and
  each `params` key must match that op's `ParamSpec` set and bounds.

YAML is **hand-rendered**, as `scripts/lib/photo-yaml.ts` does on its write path
(`renderObject`, `renderObjectsBlock`, and the comment at line 84 explaining why
a `js-yaml` round-trip is avoided). `js-yaml` is a devDependency and unavailable
to browser code regardless.

## Rendering

Two independent serializers over one `LogoGeometry`, rather than rendering SVG
and rasterizing it through an `<Image>`. That avoids the async blob-URL load,
sidesteps canvas tainting rules, and makes PNG output testable by asserting on
recorded draw calls against a fake 2D context.

**`render-svg.ts`** → an SVG string of `<path fill=… fill-opacity=…>` elements
and **no `stroke` attributes at all**. Carries `<title>` (slug), `<desc>`
(description), and a `<metadata>` element holding the definition YAML with `&`,
`<`, and `>` escaped.

**`render-canvas.ts`** → draw calls against a `CanvasRenderingContext2D`, taking
the context as a parameter so tests can pass a recorder. Scale is
`targetPx / S`.

`mstile-310x150.png` is the only non-square target: the logo is scaled to fit
the smaller dimension, centred, and the canvas background color fills the
remainder.

## Export package (`binary.ts`, `package.ts`)

The favicon set matches what `favicons.Favicons` emits, taken from the
package's own documentation — **20 PNGs plus `favicon.ico`**:

| Group           | Files                                                            |
| --------------- | ---------------------------------------------------------------- |
| standard        | `favicon-{16x16,32x32,64x64,96x96,180x180,196x196}.png`          |
| apple-touch     | `apple-touch-icon-{57,60,72,76,114,120,144,152,167,180}x{…}.png` |
| microsoft tiles | `mstile-{70x70,270x270,310x310,310x150}.png`                     |

`favicons` emits HTML `<link>` tags and no manifest or `browserconfig.xml`, so
the package includes a `favicon-links.html` snippet and neither of those files.

**One deliberate deviation:** `favicons` writes a single 64×64 `favicon.ico`.
This writes a **multi-size ICO containing 16, 32, and 48** instead, which is
what browsers actually select from.

```
<slug>.zip
├── favicon/
│   ├── apple-touch-icon-*.png     (10)
│   ├── favicon-*.png              (6)
│   ├── favicon-links.html
│   ├── favicon.ico                (multi-size: 16, 32, 48)
│   └── mstile-*.png               (4)
├── png/
│   └── <slug>-{256,512,1024}.png  small · medium · large
├── svg/
│   └── <slug>.svg
└── <slug>.yaml
```

`binary.ts` is pure functions over `Uint8Array`, no DOM:

- **CRC32** — written once, consumed by both the PNG chunk writer and the ZIP
  entry writer. This shared need is why hand-rolling the ZIP costs so little.
- **PNG `tEXt`** — splice a chunk in after `IHDR` on the blob `canvas.toBlob`
  produces, carrying the definition into every PNG. Keywords are the standard
  PNG ones: `Title` (slug), `Author`, `Description`, `Creation Time` (date),
  `Software`.
- **ICO** — a 6-byte `ICONDIR`, a 16-byte `ICONDIRENTRY` per image, then PNG
  payloads. PNG-in-ICO is supported by every browser in scope.
- **ZIP** — local file headers, data, central directory, EOCD. **Method 0
  (store), no compression**: the PNGs are already deflated and the SVG and YAML
  are small. Sizes and CRCs are known up front because everything is built in
  memory, so no data descriptors are needed. No ZIP64 — nothing approaches 4 GB.

## Interface

Four steps with a live preview pinned throughout, inside a standard
`WidgetPanel`.

```
┌─ Define a Logo ─────────────────────────────────────────────────┐
│  ① Shape   ② Style   ③ Transform   ④ Identity & Download       │
├──────────────────────────────┬──────────────────────────────────┤
│  ③ TRANSFORM   3 of 5 used   │                                  │
│                              │         ╭──────────╮             │
│  ┌ AFFINE ─────────────────┐ │        ╱            ╲            │
│  │ translate  rotate       │ │       │   preview    │           │
│  │ scale      reflect      │ │        ╲            ╱            │
│  │ shear                   │ │         ╰──────────╯             │
│  └─────────────────────────┘ │                                  │
│  ┌ SHAPE / GIS ────────────┐ │   ○ exterior  ○ interior         │
│  │ buffer     simplify     │ │   ○ band (6 cells)               │
│  │ convex hull  smooth     │ │                                  │
│  │ corner radius           │ │   [ ] dissolve band              │
│  └─────────────────────────┘ │                                  │
│                              │                                  │
│  PIPELINE                    │                                  │
│  1. rotate   30°        ✕ ↕  │                                  │
│  2. buffer   8, round   ✕ ↕  │                                  │
│  3. simplify 0.5        ✕ ↕  │                                  │
│  ＋ add step                  │                                  │
├──────────────────────────────┴──────────────────────────────────┤
│                                   ‹ Back        Continue ›      │
└─────────────────────────────────────────────────────────────────┘
```

Selecting a catalog operation opens its parameters, rendered from its
`ParamSpec` list, with its docs link:

```
┌ buffer ──────────────────────────────────── docs ↗ ─┐
│ Grow or shrink the shape by a fixed distance.       │
│                                                     │
│ distance  ●──────────────○───────────  8      req.  │
│           -64                      64               │
│ join      ( round ▾ )  round · miter · bevel  opt.  │
│ ▸ optional parameters (1)                           │
│                        Cancel      Add step         │
└─────────────────────────────────────────────────────┘
```

Step 1 picks the side count (circle, or 3–8). Step 2 sets the canvas and
interior background colors and opacities, then per-side color, opacity, and
width, and per-vertex join — each with a "same for all" toggle, since uniform is
the common case. Step 4 collects `author`, `description`, and `slug` with their
limits enforced inline, shows the resolved file manifest, and downloads the ZIP.

Preview rendering reuses `render-canvas.ts` against a real canvas, so what is
previewed is what is exported.

## Module layout

```
src/lib/widgets.ts                  Widget + WIDGETS, extracted
src/lib/balance-accounts.ts         money and distribution only
src/lib/logo/
  binary.ts        crc32 · PNG tEXt · ICO · ZIP          (pure, no DOM)
  catalog.ts       the 10 ops as data
  definition.ts    LogoDefinition · zod schema · YAML rendering
  geometry.ts      ring primitives · base polygon and circle
  package.ts       file manifest → ZIP bytes
  render-canvas.ts LogoGeometry → 2D context draw calls
  render-svg.ts    LogoGeometry → SVG string
  stroke.ts        casting: offsets, joins, cells
  transform.ts     the 10 ops + sequential pipeline
src/scripts/
  widget-balance-accounts.ts        initBalanceAccounts(), extracted
  widget-define-logo.ts             initDefineLogo(), DOM wiring only
  widgets-client.ts                 panel switching + init calls
src/pages/widgets.astro             + a WidgetPanel block and templates
```

## Testing

The 100% per-file gate is what drives the layering above: everything hard is a
pure function.

- **`geometry.ts`** — the three worked vertex-angle checks (`n = 3, 4, 6`); the
  outward-normal orientation check; `sides: 2` and `sides: 0` rejected; circle
  flattening honours the tolerance.
- **`stroke.ts`** — equal widths make a round join a circular arc (constant
  radius); a one-segment round join equals the bevel chord; unequal-width miter
  point lies on both offset lines; adjacent cells share cut edges exactly; the
  width-ceiling error path; miter-limit fallback to bevel.
- **`transform.ts`** — a test per operation asserting convexity is preserved,
  which is the tripwire guarding the invariant; affine composition equals
  sequential application; the 5-step cap.
- **`binary.ts`** — known-value fixtures: CRC32 of `"123456789"` is `0xCBF43926`;
  ICO `ICONDIR` and `ICONDIRENTRY` byte layouts; ZIP local-header and EOCD
  signatures; a round-trip asserting a spliced `tEXt` chunk leaves `IHDR` and
  `IDAT` intact.
- **`definition.ts`** — each field limit at and over its boundary; slug pattern
  accepts `hex-mark` and rejects `Hex Mark`, `-x`, `x-`, `x--y`; array lengths
  tied to `sides`; unknown op and out-of-bounds param rejected.
- **`catalog.ts`** — every entry has a reachable implementation, and every
  `ParamSpec` default sits inside its own `min`/`max`. Cheap, and it makes the
  registry self-policing.
- **`render-svg.ts`** — string assertions, including that output contains no
  `stroke` attribute, and that metadata is XML-escaped.
- **`render-canvas.ts`** — a recording fake 2D context; plus the
  `mstile-310x150` letterbox centring.
- **`widget-define-logo.ts`** — `happy-dom`, mirroring
  `tests/resume-pdf-button.test.ts`.
- **`widgets.ts`** — the existing `WIDGETS` assertions move here from
  `tests/balance-accounts.test.ts`.

happy-dom's `getBoundingClientRect()` returns zeros and it has no real canvas, so
no logic may depend on measured element geometry or on a live 2D context; both
are taken through parameters, which the renderer split already requires.

## Documentation

Three places name the Widgets space or its contents and need updating:

- `site/USER_GUIDE.md:52` — the Widgets section and its contents list.
  `USER_GUIDE.md:62-64` documents the add-a-widget recipe (one `WIDGETS` entry +
  a `WidgetPanel` + client wiring) and must be corrected for the registry's move
  to `src/lib/widgets.ts` and the per-widget client split.
- `site/USER_GUIDE.md:171` — the known-gaps list, whose "Widgets, phase 2" entry
  currently covers only balance-accounts priority weighting.
- `README.md:8` — names the four spaces and links onward.

## Explicitly out of scope

- Boolean operations (union, difference, intersection) and the non-convex shapes
  they would unlock — stars, rings, cutouts. Excluded above, with the reason.
- Saving or loading a definition file back into the widget. The YAML ships as
  documentation of the download; re-importing it is a separate feature.
- Text, images, or more than one shape per logo.
- Gradients and patterns. Fills are flat color plus alpha.
- Any server-side rendering, storage, or sharing of generated logos.
- `browserconfig.xml` and `site.webmanifest`, which `favicons` does not emit
  either.
- Rust, and any wasm build step.
