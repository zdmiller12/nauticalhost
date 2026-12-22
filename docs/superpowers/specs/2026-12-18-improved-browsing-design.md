# Improved Compendium Browsing — Design

## Goal

Give the Compendium a second browsing dimension. Today one control — "Sort by
Date / Tier" — drives one presentation, a grid of thumbnails. This adds a
**View** dimension (Thumbnails or Map) crossed with the existing sort, plus
filtering by date range and tier that applies to both views.

In Map view the collection appears as pins over OpenStreetMap tiles, colored by
whatever the sort key is, with a legend. A pin's photos appear in a hover popup
that freezes on click; from there a photo page is one click away.

## Delivery in two cycles

This spec covers both cycles, but only **cycle 1** goes to an implementation plan
now.

**Cycle 1 — filtering works end to end.** `photo-browse.ts`, the
`compendium-routes.ts` generalization from `SortKey` to `BrowseState`,
`BrowseControls.astro` minus its View toggle, grid filtering and the live count in
`compendium-client.ts`, the retuned tier palette, and the filter-aware photo-page
nav. The Compendium gains date and tier filtering over the existing grid.

**Cycle 2 — the map view.** The `map-stage.ts` extraction, `CompendiumMap.astro`,
`compendium-map.ts`, `map-clusters.ts`, `map-legend.ts`, `fitBounds`, the popup,
and the View toggle that reveals all of it.

Filtering first because the map consumes the state model that cycle 1 builds, and
because it is the half of the request that touches no map code at all — the
riskiest work then starts on a foundation that is already proven in the browser.
Two consequences that must hold, or cycle 1 ships something broken:

- **No View toggle renders in cycle 1,** and `view` is absent from the URL
  contract until cycle 2. A toggle with one reachable option is worse than no
  toggle.
- **The tier palette is retuned in cycle 1,** not cycle 2, even though pins are
  what motivated it. `TierBadge` is the only consumer until the map exists, so
  landing it early puts the new ramp in front of real eyes — and against real tier
  spread, once the pending tier updates are in — a whole cycle before anything
  depends on it being right.

## What the published data allows

Three facts about the existing data shape the whole design, and every decision
below traces back to one of them.

**Coordinates are rounded to ~1 km.** `formatLocation`
(`site/src/lib/photo-display.ts:36`) rounds to `COORDINATE_DECIMALS = 2` before
anything is published, and `MAX_ZOOM` in `site/src/lib/slippy-map.ts:52` is
capped at 14 for the same reason — zooming to street level would imply precision
the data does not have. Both constants stay untouched here.

**Pins therefore collide, and some collide permanently.** Across the 55 located
photos there are 10 distinct rounded coordinates, sized 15, 13, 12, 5, 2, 2, 2,
2, 1, 1. At zoom 14 a 0.01° separation is roughly 146 px, so *distinct*
coordinates always pull apart if you zoom far enough — but identical ones never
do. A pin is a *place*, not a photo, and the design says so throughout.

> **Amended 2026-12-21.** This paragraph originally read "20 distinct
> coordinates, one of them holding 7 photos", which was measured before
> rounding. The real figures are above, and the largest permanently
> unsplittable pin holds **15**, not 7 — which is what the popup's mini-grid
> cap and the spiderfy fan have to survive. Nothing failed when the data moved,
> because the reasoning about cluster sizes lives in prose rather than in a
> test.

**Not every photo has a location.** 3 of 58 carry no coordinates. The map states
this rather than silently dropping them.

## Terminology

The request called this a browsing "dimension" and invited renaming. The chosen
vocabulary:

- **View** — Thumbnails | Map. The presentation.
- **Sort by** / **Color by** — one select, one URL parameter, label following the
  view. Nothing is ordered on a map, so in Map view the control reads "Color by"
  and the legend explains the encoding. Grid view keeps "Sort by" unchanged.
- **Filters** — date range and tiers. Everything shows by default.

## URL contract

All browse state travels in the URL, defaults omitted:

```
/compendium?view=map&sort=tier&from=2025-11-01&to=2026-06-30&tiers=S,A,B
```

| Parameter | Values | Default (omitted) |
|---|---|---|
| `view` | `thumbnails` \| `map` | `thumbnails` |
| `sort` | `date` \| `tier` | `date` |
| `from` / `to` | `YYYY-MM-DD`, inclusive | collection bounds |
| `tiers` | comma-separated subset of `S,A,B,C,D,E,F` | all tiers |

This extends the existing contract rather than replacing it: `?sort=` keeps its
current meaning and its current consumers, so an old link still resolves.

`site/src/lib/compendium-routes.ts` currently takes a bare `SortKey`. It grows to
take a `BrowseState`, with `parseBrowseState(URLSearchParams)` and
`browseQuery(state)` as the single encode/decode pair. Every consumer — the grid,
the map, the popup's links, the photo page's nav — reads state through that pair,
so the question "what does `next` mean right now" has exactly one answer.

## Module layout

The repo's existing split holds: pure logic in `src/lib/` (no DOM, tested to the
per-file 100% gate), DOM wiring in `src/scripts/`, markup in `src/components/`.

### New pure modules

| Module | Owns |
|---|---|
| `src/lib/photo-browse.ts` | `BrowsePhoto`, `BrowseFilter`, `BrowseState`, `filterPhotos`, `parseBrowseState`, `browseQuery` |
| `src/lib/map-clusters.ts` | Grouping projected points into clusters at a zoom; the `splittable` determination |
| `src/lib/map-legend.ts` | `legendFor(photos, sortKey)` → a discrete tier scale or a continuous date scale; `colorForDate` |

`BrowsePhoto` is `PhotoSummary` plus `latitude` and `longitude` and nothing else —
the map needs coordinates, and §"The popup" explains why it needs no image data.
Fields stay in alphabetical position per the repo convention.

`BrowseState` is the whole of what the URL carries, and nothing reads the query
string except its parser:

```ts
interface BrowseFilter { from: string | null; tiers: Tier[]; to: string | null }
interface BrowseState { filter: BrowseFilter; sort: SortKey; view: ViewKey }
```

`photo-browse.ts` is deliberately separate from `photo-sort.ts`: sorting is shared
with the build-time photo pages, while browse state is a browser concern, and
`photo-sort.ts` is already carrying its weight.

### Extended

`src/lib/slippy-map.ts` gains `fitBounds(locations, viewport)` → `{ center, zoom }`,
returning the world-pixel center and the largest zoom that frames every location.
It clamps through the existing `clampZoom`, so the cap is respected by
construction rather than by a caller remembering to.

### New scripts and components

| File | Role |
|---|---|
| `src/scripts/map-stage.ts` | The shared pan/zoom/expand engine (see below) |
| `src/scripts/compendium-map.ts` | Pins, clusters, spiderfy, popup |
| `src/components/BrowseControls.astro` | The shared control bar |
| `src/components/CompendiumMap.astro` | Map stage, legend, popup shell |

`src/scripts/compendium-client.ts` grows view switching and grid filtering.
`src/scripts/photo-nav.ts` grows filter-aware neighbors (see §"Photo-page
prev/next").

## Extracting the map stage

`src/scripts/photo-map.ts` already holds ~200 lines of drag, pinch, wheel,
double-click, keyboard and expand wiring. The Compendium map needs all of it; the
only difference is what gets drawn over the tiles.

So that wiring moves to `src/scripts/map-stage.ts` as
`createMapStage(root, { onRender })`, owning the center (in world pixels), the
zoom, the pointer set, the tile field and the expand toggle, and invoking
`onRender` on every change. `photo-map.ts` becomes a thin consumer that draws one
pin; `compendium-map.ts` is a consumer that draws N clusters.

This extraction is cheap precisely because `photo-map.ts` holds its center in
world pixels rather than as a latitude/longitude — a choice its header comment
already explains. World pixels do not depend on what is drawn or on the stage's
size, so the engine needs no knowledge of its overlay, and pan/zoom stay exact
instead of drifting through a `project`/`unproject` round trip.

`tests/photo-map.test.ts` must keep passing unchanged across this refactor. That
is the guardrail: if the mini-map still behaves, the extraction was faithful.

## Pins, clusters and spiderfy

On every render, `compendium-map.ts` projects the filtered located photos and
hands them to `map-clusters.ts`, which groups any within a ~44 px radius at the
current zoom. Output is one entry per cluster with its member slugs, its centroid
in world pixels, and a `splittable` flag.

**A cluster is `splittable` when its members hold ≥2 distinct coordinates *and*
the current zoom is below `MAX_ZOOM`.** A splittable cluster can be opened by
zooming toward its centroid — the ordinary clustering behaviour, and because 0.01°
is ~146 px at zoom 14, it always eventually separates genuinely-distinct places.

An unsplittable cluster **spiderfies** instead: members fan onto a circle of
leader lines radiating from the anchor, each leaf a pin of its own, and clicking a
leaf opens the popup for that single photo. This is not a second feature bolted on
— it is what "zoom in farther" resolves to when farther does not exist. Without
it, the 15-photo cluster would be a marker nothing could ever open, at any zoom,
forever.

### Where the cluster action lives

Clicking a marker must do one thing, and the request already assigned it: freeze
the popup. So **click always freezes the popup**, for single pins and bubbles
alike, and the cluster action moves *into* the popup header as a labelled
control — "Zoom in to separate" when the cluster is splittable, "Fan out" when it
is not.

Letting a bubble-click zoom instead would have given the same gesture two
different meanings depending on how many photos happened to share a coordinate,
and would have made the collection's largest cluster — the 15-photo one — the only
marker whose click did nothing at all. Routing it through the popup also means the
action arrives with a label explaining what it will do, rather than as a gesture
to be discovered.

Rendering:

- A single-member pin takes its bucket's color.
- A multi-member bubble is sized by member count and shows the count as a label.
- A multi-member bubble gets a segmented ring carrying **one wedge per member**,
  ordered by the active scale, so a mixed cluster is visibly mixed rather than
  arbitrarily assigned one member's color. Per-member rather than per-bucket
  because date is continuous and has no buckets to segment by: under Color by Date
  the ring reads as a small time-wheel of its members' own dates, and under Color
  by Tier adjacent members sharing a tier simply merge into one visual band. One
  implementation serves both scales.
- Every pin and bubble carries a white outline and drop shadow, so color is never
  the only thing distinguishing a marker from the terrain beneath it.

## The popup

A pin is a place, so the popup is a place card: the coordinate label, the photo
count, a small `×`, and a mini-grid of the photos at that pin. Hovering a pin
opens it; clicking freezes it so it survives the pointer leaving; `×`, Escape, or
a click on the map dismisses it.

**The mini-grid holds the real `PhotoCard` nodes**, borrowed from the hidden
thumbnail grid and released back on close — not a second card implementation.

> **Amended 2026-12-21.** It holds at most **four** of them, with the count
> line reading "Showing 4 of 15 photos here" beyond that. The stage is 28rem
> and clips its overflow, and a row of real cards is ~153px, so a fifth card
> was being cut away with no scrollbar and nothing to say it existed. A cap
> rather than a scroll container because an unfrozen popup is
> `pointer-events: none` — the other half of keeping a popup from stealing its
> own marker's pointer — so a hovered popup would offer a list that cannot be
> scrolled. The remaining photos stay reachable through the header's existing
> "Fan out" / "Zoom in to separate".

Reuse works because the card is already exactly what the popup needs. The one
thing that would have broken it is a per-photo "View" button, which cannot nest
inside `PhotoCard`'s single wrapping anchor; but the card *being* a link already
satisfies the request's "a link or button to View", so no nested control is
needed. And `PhotoCard` is an `<li>` with `h-full` whose parent `<ul>` owns the
column count, so moving a node into the popup's narrower grid just reflows it.

The grid's owner is `compendium-client.ts`, so `adopt(slugs)` and `release()` are
exported from there and *called* by `compendium-map.ts`. The map never reaches
into the grid itself. Borrowing is governed by one invariant:

> The popup borrows with `adopt(slugs)` and returns with `release()`, and
> `release()` runs at the top of every grid-mutating path — close, pin change,
> view switch, sort change, filter change.

`release()` is not new machinery. `applySort` (`compendium-client.ts:11`) already
re-appends every card to the grid in sort order; that is how sorting works today.
Returning borrowed cards is a call to code that already exists and is already
tested.

Two consequences, both accepted:

- **The grid's cards stay in the DOM in Map view**, hidden rather than removed,
  because the popup draws from them. The page already ships that markup, so this
  costs nothing new.
- **The popup inherits future `PhotoCard` changes for free** — which matters, since
  restoring the "Sort by Camera" UI is still outstanding and would add a field to
  the card.

## Controls, filters and legend

One `BrowseControls.astro` bar sits above the content, identical in both views —
consistency was chosen over the originally-preferred in-map placement, so there is
one control implementation and no overlay panel competing with the map for space
in `BaseLayout`'s `max-w-3xl` measure.

The bar holds:

- **View** — Thumbnails / Map toggle.
- **Sort by / Color by** — the existing select, label following the view.
- **Tiers** — seven checkboxes, all checked by default.
- **Dates** — two native `<input type="date">`, bounded to the collection's actual
  capture span (2025-09-13 to 2026-08-30 today). Native inputs over a custom
  dual-handle slider: accessible and keyboard-navigable for free, and no new
  control to carry to 100% coverage. CLAUDE.md's `NumericField` pairing convention
  is built around a *single* number input mirrored by one slider, which a
  two-handle range is not, so this is not a departure from it.

Beneath the bar, a live count — `55 of 58 photos` — and in Map view a second line,
`3 photos have no location`.

The legend renders in the map's corner from `legendFor`, which returns one of two
shapes because tier and date are two different kinds of scale:

```ts
type Legend =
  | { kind: 'tier'; buckets: { color: string; label: string; slugs: string[] }[] }
  | { kind: 'date'; from: string; marks: number[]; to: string };
```

For **tier** — an ordinal scale — the buckets are the tiers present in the
filtered set, in tier-rank order, each a swatch beside its label.

For **date**, the color is a **continuous sequential ramp** across the filtered
span, and the legend is a gradient bar labelled with the span's endpoints.
`marks` carries each photo's fractional position along that span, drawn as a
notch beneath the bar — a rug plot of where the collection actually falls.

Date is a continuous quantity, so it gets a continuous encoding. Binning it into
fixed bins was the earlier decision here and it was wrong in both directions at
once: two photos a day apart can straddle a bin boundary and render maximally
different, while two photos ten weeks apart inside one bin render identical. The
rejected rationale — that the legend stands in for a time axis, and an axis with
uneven ticks misreads — argues against binning itself, since bins are very chunky
ticks.

What binning bought, and what replaces it:

- **Matching a pin to a date.** Swatches let a visitor name a bucket; a ramp only
  places a pin along the span. Both are approximate, and bins add false precision
  at the boundaries and false identity within a bin.
- **Showing gaps.** Empty bins were kept deliberately, because a season with no
  photos is information. The rug plot keeps that and improves on it: the notches
  show the real distribution, not merely which fifths happen to be empty.
- **A single bucket shape for both modes.** Given up on purpose. The tagged union
  is slightly more type surface in exchange for being honest that an ordinal
  scale and a continuous one are not interchangeable.

**The date ramp uses a different hue family from the tier greens**, with monotone
lightness so the signal survives any color vision. Two "Color by" modes that
produced the same colors would make the control's setting unreadable from the map.

`bucketDatesForLegend` does not exist in this design. The equal-time-versus-
equal-count question was created by binning, not by the data.

## Tier palette

`--color-tier-s` through `--color-tier-f` (`site/src/styles/global.css:38-44`) are
a seven-step monochrome ramp, `#5f7a4a` to `#d8d4c8`, stepping about 5% in
lightness. That is fine for `TierBadge`, where an 8 px dot sits beside the words
"Tier E" and the label does the identifying. It fails as a map pin, which has no
adjacent label, sits on variable terrain, and must be told from six siblings at a
glance.

Tier is an **ordinal** scale — swapping S and F changes the meaning — so the ramp
stays **one hue with monotone lightness steps**, and the fix is to widen the
lightness span rather than to introduce hues. A multi-hue ramp would be a rainbow,
which hides the ordering it is supposed to show.

Measured against the four ordinal checks (monotone lightness, adjacent ΔL ≥ 0.06,
light-end contrast ≥ 2:1 on surface, hue spread ≤ 40°), the current ramp fails
three:

```
[PASS] Lightness monotone
[FAIL] Adjacent ΔL          gaps 0.043–0.058, floor 0.06
[FAIL] Light-end contrast   #d8d4c8 at 1.38:1 vs #faf6ef, floor 2:1
[FAIL] Single hue           hue spread 41°, ceiling 40°
```

**Retuned, the ramp needs a dark-mode counterpart it does not currently have.**
`.dark` overrides the neutrals and `--color-clay` but no tier token, which is only
survivable because every current step is mid-tone — the same property that makes
the steps indistinguishable. Widening the span puts the dark end below usable
contrast on `#211e1a`, so dark mode gets its own *selected* steps on the same hue,
not an automatic flip. In both modes S is the step furthest from the surface and F
the nearest, so "S stands out most" reads the same way in either theme.

One hue family, used everywhere, was chosen over a map-specific ramp so a tier
never reads as two different colors depending on which page you are on. The cost
is that badge appearance shifts site-wide, and more than slightly — accepted
deliberately, since the alternative is a palette that cannot do the job it is
being asked to do.

Only tiers C and E appear in the collection today, so the ramp is validated
against the numeric checks rather than by eye against live data.

## Photo-page prev/next

`[slug].astro:23` prerenders one `<nav>` per sort key and `photo-nav.ts` reveals
the one matching `?sort=`. Filter combinations cannot be enumerated that way.

Photo pages therefore ship the `BrowsePhoto` list (~4 KB for all 58) and
`photo-nav.ts` recomputes index, prev, next and total client-side when filter
parameters are present, rewriting the visible nav's links and counter. The
prerendered navs remain the no-JS and no-filter path, so nothing regresses when
scripting is unavailable.

Without this, clicking "View" from a filtered map and then pressing "next" lands
on a photo the visitor had filtered out.

## Testing

`npm test` enforces per-file 100% coverage over `scripts/` and `src/`, so every
module here ships with its tests in the same change.

| Target | Approach |
|---|---|
| `photo-browse.ts` | Unit: filter boundaries (inclusive dates, empty tier set, absent params), round-tripping `parseBrowseState` ↔ `browseQuery` |
| `map-clusters.ts` | Unit, pure point math in the style of `slippy-map.test.ts`: grouping radius, the `splittable` determination at and below `MAX_ZOOM`, identical-coordinate clusters |
| `map-legend.ts` | Unit: tier bucket ordering and labels, tiers absent from the filtered set; for date, ramp endpoints, monotone position mapping, rug-mark positions, and the degenerate spans — a single photo, a one-day span (zero width, no division by zero) and an empty set |
| `fitBounds` | Unit: single point, antimeridian span, a span wider than `MAX_ZOOM` allows |
| `map-stage.ts` | Covered by `tests/photo-map.test.ts` continuing to pass unchanged |
| `compendium-map.ts` | happy-dom, in the style of `photo-map.test.ts`: pin rendering, click freezing the popup for both single pins and bubbles, the popup header offering zoom vs. fan-out per `splittable`, dismiss by `×`/Escape/map-click, `adopt`/`release` returning every card |
| `compendium-client.ts` | happy-dom, extending `compendium-client.test.ts`: view switch, filter application, URL sync |

The `adopt`/`release` invariant gets an explicit test — after any sequence of
view switches, sort changes and popup interactions, the grid holds all 58 cards in
the correct order.

## Out of scope

- Raising `MAX_ZOOM` or `COORDINATE_DECIMALS`. Both encode a privacy decision.
- Server-side filtering. The site is static and the whole collection is 58 photos.
- Filtering by object, species or camera. "Sort by Camera" is tracked separately.
- Clustering across zoom levels via a precomputed hierarchy. At 58 photos,
  clustering per render is cheap.
