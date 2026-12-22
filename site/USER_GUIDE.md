# `site/` — User One-Pager

Astro 7 + Tailwind 4 static site. Five spaces: Home, the photo "Compendium", Personal (where to find Zack elsewhere online), Professional (a link to LinkedIn), and Widgets (small browser-side tools). Deployed to Cloudflare Workers (static assets). All commands below run from `site/`.

## Setup

| Need | Detail |
|---|---|
| Node | 22.12.0 (`.nvmrc`; `engines` >= 22.12) |
| Install | `npm install` |
| Env file | `cp .env.example .env` (gitignored) — only needed for the scripts, not for `dev`/`build` |

`.env` values: `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`, `PUBLIC_R2_BASE_URL`, `INATURALIST_APP_ID/APP_SECRET/USERNAME/PASSWORD`, optional `PRIVATE_GEOMETRY_WKT` (photos inside this polygon get private iNat geoprivacy and have lat/lon stripped from YAML).

## Everyday commands

| Command | What it does |
|---|---|
| `npm run dev` | Dev server (or `astro dev --background`; manage with `astro dev stop/status/logs`) |
| `npm run build` | Build to `dist/` |
| `npm run preview` | Serve the production build locally |
| `npm test` | Vitest + coverage; **100% per-file threshold** on `scripts/` and `src/` (report: `coverage/index.html`) |
| `npm run generate-favicon` | Rewrites `public/favicon.{svg,png,ico}` from the nav's wheel. Run it after changing `WHEEL` |

## Layout

- `src/pages/` — `index`, `compendium` (+ per-photo routes), `personal`, `professional`, `widgets`
- `src/content/photos/*.yaml` — content; schemas in `src/content/schema.ts`, collections wired in `src/content.config.ts`
- `src/data/` — hand-edited data that isn't a content collection (`social-links.ts`)
- `src/components/`, `src/layouts/`, `src/lib/`, `src/scripts/` (client JS), `src/styles/`
- `scripts/` — CLI tools (`publish-photo`, `publish-photo-csv`, `sync-inaturalist`, `generate-favicon`); `tests/` — Vitest
- `public/` — static files.

## Personal page

`/personal` holds an **Online Presence** section: the same `src/data/social-links.ts`
list the footer renders as plain text, shown here as brand-colored pill buttons
with each destination's own mark (the pattern the compendium's iNaturalist
button uses).

- Adding a link = one `socialLinks` entry; the footer and the pills both follow,
  and `tests/social-links.test.ts` requires a `brandColor` and a drawable icon.
- `icon` is either `{ d, kind: 'path' }` (an SVG path, taken from
  [simple-icons](https://simpleicons.org)) or `{ kind: 'image', src }` for marks
  that ship only as raster — iNaturalist isn't in simple-icons and reuses
  `public/images/inaturalist-bird-white.png`.
- `brandColor` is applied as an inline `style`, never a `bg-[...]` class:
  Tailwind only emits utilities it can see as literal strings, so an
  interpolated class would render with no background at all. Hover uses the
  static `hover:brightness-90` instead of a second hardcoded shade per brand.

## Professional page

`/professional` just links out to [LinkedIn](https://linkedin.com/in/zdmiller12)
(from `src/data/social-links.ts`) rather than rebuilding a résumé page —
a from-scratch version would have ended up duplicating the LinkedIn profile.

## Widgets

`/widgets` is an accordion of small, self-contained client-side tools: a list of
widget names, exactly one expanded at a time (the first by default; state isn't
persisted across loads).

- The catalog is the `WIDGETS` array in `src/lib/widgets.ts`. Each entry has an
  `id`, `name`, `summary`, and optional `intro`/`introLabel` — the intro is
  authored HTML rendered in a bordered info box at the top of the expanded panel
  (`introLabel` names that box for screen readers).
- Adding a widget = one `WIDGETS` entry + a `<WidgetPanel widgetId="...">`
  block in `src/pages/widgets.astro` + a `src/scripts/widget-<id>.ts` exporting
  an `init<Name>()` that `src/scripts/widgets-client.ts` calls.
  `widgets-client.ts` itself holds only the panel switching; each widget's own
  module guards on its markup and returns silently when it isn't on the page.
  `WidgetPanel.astro` **throws at build time** if the `widgetId` isn't
  registered, so a typo fails `npm run build` instead of shipping a panel with
  no heading. (A registered widget with no panel is fine — that's the normal
  state while one is being built.) The widget list collapses at every width,
  not just on a phone; collapsing it on a desktop hands the width back to the
  panel. Numeric inputs go through
  `NumericField.astro` rather than a bare `<input type="number">`; see
  "Numeric controls" below.
- **Balance Accounts** (widget #1) distributes a sum across accounts so their
  totals end up as equal as possible, using a water-filling algorithm. All money
  is held in the currency's minor units (integers) so nothing drifts; the
  currency picker covers every ISO currency the runtime knows, with minor-unit
  digits read from `Intl` (2 for USD, 0 for JPY, 3 for KWD). Whatever can't be
  split into whole units is reported as **Amount Not Distributed** rather than
  being handed to an arbitrary account.
- **Definicon** (widget #2) builds a mark from a regular polygon or circle
  and downloads it as one ZIP: SVG, PNG at 256/512/1024, the twenty-PNG favicon
  set `favicons.Favicons` emits plus a multi-size `favicon.ico`, a
  `favicon-links.html` snippet, and a YAML definition file. Four steps — shape,
  style, transform, identity — with a live preview drawn by the same renderer
  the export uses. Everything is client-side; `src/lib/logo/` adds no
  dependencies.
  - Per-side colour, opacity and width are **cast into filled polygons**
    (stroke-to-path) before any transformation runs. That is what lets styling
    survive topology changes, and it is the only way per-side widths are
    expressible in SVG at all, since one `<path>` carries one `stroke-width`.
  - Up to five transformations run in sequence, chosen from the data-driven
    catalog in `src/lib/logo/catalog.ts`; the UI renders its own controls from
    each operation's `ParamSpec` list, so adding an operation needs no markup
    change.
  - **Convexity is a pipeline invariant** and it is load-bearing: it is why no
    polygon-boolean library is needed. The reasoning is in the docblock at the
    top of `src/lib/logo/transform.ts`, and a catalog-driven convexity sweep in
    `tests/logo-transform.test.ts` is the tripwire. An operation that can
    produce a non-convex ring breaks this and *does* need a boolean library.
  - The preview, the numbering diagram and **Curve quality** sit above the
    step tabs, because all three describe the shape rather than one step of
    editing it. The numbering box is boxed to the preview's own height so the
    two read as a pair.
  - Sides and corners are **one list**, ordered the way the boundary is walked:
    side 0, the corner it ends at, side 1, and so on round to vertex 0, where
    the last side meets the first. `joinControls` is indexed by vertex rather
    than by row order, so it stays aligned with `vertexJoins` despite that
    rotation.
  - **The widget list borrows the left margin rather than the column.** Every
    page on the site shares one measure (`max-w-3xl`), and that column's left
    edge is a line the nav above it starts on too — widening the Widgets page
    alone would have broken it. Instead, past the `gutter` breakpoint
    (`1216px`, defined in `global.css` as the width at which the margin can
    hold a 12rem list plus its gap), the sidebar is `absolute right-full`:
    out of the flex flow, hanging in the margin, so the panel grows to the
    full 768px with nothing moved. Its contents are right-justified so the
    list reads toward the panel it controls, and the current item's clay
    accent moves to its right edge for the same reason. Narrower than
    `gutter` there is no margin to borrow, so the list nests back inside the
    column — **above** the panel, never beside it. A column beside the panel
    would push the panel off the shared line, which is the one thing the
    arrangement exists to protect, so the panel's left edge is the same at
    every width from 360px up.
  - **The list's two behaviours key off two different widths**, because they
    answer different questions. Whether it is open on arrival is about room
    to show it, so only a phone (`768px`) starts it collapsed. Whether
    picking a widget puts it away is about where it sits: out in the margin
    it costs the widget nothing and stays open; nested above the panel it is
    on top of the widget you just chose, so it tucks away. That second
    threshold is `GUTTER_QUERY` in `widgets-client.ts`, and a test pins it to
    `--breakpoint-gutter` so the script and the stylesheet cannot drift.
  - The collapse arrows are pinned to whichever edge of the list does not move
    when it collapses — the left edge in the column, the right edge out in the
    margin — so `<<<` and `>>>` never jump.
  - The mark's size within its frame is fixed (`DEFAULT_CIRCUMRADIUS`, 0.4 of
    the canvas) rather than offered as a control. A logo is rasterized into
    whatever box it lands in, so its size relative to its own frame is a
    property of the export, not a choice.
  - Help that would otherwise be a paragraph is a diagram: side and vertex
    numbering, the three join styles, what curve quality costs, a before/after
    for every catalog operation, and what chaining steps does are all
    **generated at build time by the functions the widget itself runs**
    (`vertexAngles`, `castStroke`, `arcSegments`, `runPipeline`). The help
    cannot drift into describing a shape the code does not build. Each
    operation's diagram comes from its own `demo` parameters and its prose from
    its own `whenToUse`, both in `catalog.ts`, so adding an operation still
    needs no markup change.
  - The **site mark in the nav is built from this widget's own parts**
    (`src/lib/logo/wheel.ts`). The widget cannot draw a captain's wheel —
    convexity is a pipeline invariant and a wheel is emphatically non-convex —
    but every *part* of one is convex, so the mark is six ordinary logo
    definitions stacked: a rim annulus, a hub annulus, and four squares scaled
    thin and rotated, whose ends run past the rim and become the eight
    handles. Nothing in it reaches past what the catalog offers; only the paint
    is the nav's, so the mark follows the theme.
  - `convexHull` is **a no-op in practice**. Convexity is a pipeline invariant,
    so the hull of anything this widget builds is that shape itself. It is kept
    as a guard against a future operation that can dent an outline, and its
    help says so rather than implying an effect it does not have.

### Numeric controls

Every numeric parameter in a widget is a linked pair — an editable number
input plus a slider labelled with its own end points, so the allowable range is
visible rather than discovered by trial. Use `NumericField.astro` for a control
the page knows about and `createNumericField` (`src/lib/numeric-field.ts`) for
one built at run time; both are wired by the same `linkNumericField`.

Only the number input carries `min`/`max`/`step`. The slider and the two end
labels read them from it, so a range is declared exactly once. Read and listen
to the number input, never the slider. Two consequences worth knowing:

- A drag reports `change` on **every** move, not only on release, so previews
  track the thumb.
- Two layouts, one DOM, differing only in which grid the wrapper uses. Stacked
  is the default and puts the input hard against the right edge, which is what
  lets a colour swatch above it line up. `inline` puts caption, input and
  slider on one line, for rows that repeat — the side rows use it, and its
  first two columns are fixed widths because each field is its own grid and
  content-sized columns would not agree between them.
- Anything that propagates one row's edit to others (the "same for all"
  toggles) must write the sibling controls **in place**. Re-rendering the rows
  would tear out the slider the pointer is still holding and kill the drag.

### Help popovers

`HelpTip.astro` is a `<details>`, so the explanation opens and closes before
any script runs. `src/lib/help-tip.ts` adds the four dismissals a bare
`<details>` has no notion of: the ✕, the "Close" link, a click anywhere
outside, and Escape. Opening one closes the others, so only one explanation
ever sits on top of the controls. The outside-click listener is attached once
per document, in capture phase — a click outside is by definition not an event
any one popover receives, and capture survives a handler that stops
propagation on the way back up.

### One toggle with non-obvious semantics

- **Same sides** reaching *checked* over values that have drifted apart
  restores the **defaults** rather than electing one row's value. There is no
  principled way to pick which side wins, so none does.
- **Same corners** behaves the same way for vertex joins.

## Compendium browsing

`/compendium` crosses two dimensions: a **View** (Thumbnails or Map) and the key
it is browsed by (Date or Tier) — one select, labelled "Sort by" in Thumbnails
and "Color by" in Map, since nothing is ordered on a map. Filters apply to both
views, and everything shows by default.

All browse state travels in the URL, defaults omitted, so any view is a
shareable link:

| Parameter | Values | Default (omitted) |
|---|---|---|
| `view` | `thumbnails` \| `map` | `thumbnails` |
| `sort` | `date` \| `tier` | `date` |
| `from` / `to` | `YYYY-MM-DD`, inclusive | collection bounds |
| `tiers` | comma-separated subset of `S,A,B,C,D,E,F` | all tiers |

`parseBrowseState` / `browseQuery` (`src/lib/photo-browse.ts`) are the only
encode/decode pair, so "what does *next* mean right now" has one answer.

- **The control bar** (`BrowseControls.astro`) is identical in both views. The
  date inputs are native, bounded to the collection's real capture span; beneath
  the bar a live count reads `N of M photos`, plus a second line in Map view
  counting photos with no location (3 of 58 today carry no coordinates).
- **Pins are places, not photos**, and cluster within ~44 px. A cluster can be
  opened by zooming only when its members hold ≥2 distinct coordinates *and* the
  zoom is under `MAX_ZOOM`; otherwise the popup offers **Fan out**, which fans
  the members onto leader lines. Without that, the collection's 7-photo
  single-coordinate cluster would be unopenable at any zoom.
- **A marker click never zooms** — it freezes the popup open. Hover opens it
  unfrozen; `×`, Escape, or any map movement closes it. The cluster action lives
  in the popup header as a labelled button, so it says what it will do.
- **The popup shows the real `PhotoCard` nodes**, borrowed from the thumbnail
  grid and returned on close (`adopt`/`release` in `compendium-client.ts`, which
  owns the grid). So in Map view the grid's cards stay in the DOM, hidden rather
  than removed, and the popup inherits future card changes for free.
- **A place card is a glance, not a gallery.** The mini-grid shows at most
  `POPUP_GRID_CAP` (4) cards and says "Showing 4 of 15 photos here" when a pin
  holds more; the stage is 28rem and clips what it cannot fit, so a fifth card
  would be cut away unseen. The rest are one labelled click away — "Fan out"
  for a pin that can never separate, "Zoom in to separate" for one that can.
  15 photos share a single rounded coordinate today, so this is the normal
  case, not an edge one.
- **The popup is placed against the stage's edges, and re-placed when it
  grows.** It flips to the near side of its marker rather than overrunning the
  stage, and since the borrowed cards' images arrive after the popup opens
  (~110px of growth against ~20px of slack), a `ResizeObserver` re-places it
  instead of trusting the first measurement.
- **Overlays over the map are pointer-transparent unless they need not to be.**
  The legend holds nothing interactive, so it takes `pointer-events-none`
  outright; the zoom/expand cluster's wrapper does too, with the three buttons
  taking `pointer-events-auto` back individually — otherwise the wrapper's box
  and the gaps between the buttons are dead zones that swallow hovers meant for
  a pin underneath. A pin under an actual button is still unreachable until you
  pan, the way it is on any map with overlay controls.
- **The stage pans; it never scrolls.** It clips its overflow but is still a
  real scroll container with no scrollbar, so focusing a marker button outside
  the view would have the browser scroll the whole map's contents under the
  clip with nothing to scroll them back. `map-stage.ts` undoes any scroll of
  itself. (Focus still does not *pan* to an off-view marker — a known gap, and
  a larger change.)
- **A photo page's prev/next follows the filters.** `photo-nav.ts` recomputes
  index, prev, next and total client-side when filter parameters are present;
  the prerendered per-sort navs remain the no-JS path.
- **Privacy is unchanged by any of this.** Coordinates are published only
  through `formatLocation`, rounded to `COORDINATE_DECIMALS` (~1 km), and
  `MAX_ZOOM` stays capped so the map cannot out-zoom that rounding.

## Publishing a photo

```
npm run publish-photo -- <path-to-image> <r2-key-prefix> [--species "<scientific name>"] [--box <left>,<top>,<right>,<bottom>] [--lat <deg> --lon <deg>] [--no-save-crops] [--no-dialog] [--no-inaturalist|--no-r2|--no-yaml] [--only-inaturalist|--only-r2|--only-yaml]
```

**Standard usage** — publish a new wildlife photo to iNaturalist, R2, and generate its YAML in one shot:

```
npm run publish-photo -- ~/photos/2026-06-14-osprey-nest.jpg ospreys --species "Pandion haliaetus"
```

This uploads the image to R2 at `ospreys/2026-06-14-osprey-nest.jpg`, creates an iNaturalist observation for *Pandion haliaetus* (pre-filling `objects` in the YAML from it), and writes `src/content/photos/2026-06-14-osprey-nest.yaml`.

Other examples:

```
# No species ID yet — skip iNaturalist, still upload to R2 and write YAML
npm run publish-photo -- ~/photos/unknown-bird.jpg birds

# Image already on R2 and iNat observation already created (or YAML is older
# and missing the `other` EXIF catch-all) — just (re)generate the YAML
npm run publish-photo -- ~/photos/ospreys/nest.jpg ospreys --only-yaml

# Only create the iNaturalist observation (R2 upload and YAML already done)
npm run publish-photo -- ~/photos/ospreys/nest.jpg ospreys --species "Pandion haliaetus" --only-inaturalist

# Two organisms in one photo, each with its own box, pairing by position
# (1st --box goes with 1st --species, 2nd with 2nd)
npm run publish-photo -- ~/photos/ospreys/pair.jpg ospreys \
  --species "Pandion haliaetus" --box 0.1,0.2,0.4,0.6 \
  --species "Haliaeetus leucocephalus" --box 0.5,0.3,0.9,0.7

# Upload to R2 without touching iNaturalist or YAML
npm run publish-photo -- ~/photos/scenery/sunset.jpg landscapes --no-inaturalist --no-yaml
```

- Slug = image file stem; R2 key = `<prefix>/<filename>`.
- Actions: `inaturalist` (needs `--species`), `r2`, `yaml`. Skip with `--no-<action>`, run only some with `--only-<action>` (combine multiple `--only-*` flags to run exactly those together).
- `--box <left>,<top>,<right>,<bottom>` marks where an object sits in the photo, as fractions (0–1) of the displayed image measured from the top-left. The Nth `--box` pairs with the Nth `--species`; boxes are optional, so a species can go unboxed. A box has three effects: only that box's crop is sent to iNaturalist as the observation photo, the Compendium thumbnail crops to the first object's box (expanded to the photo's own aspect ratio), and the photo page opens zoomed to the first box.
- If no `--species`/`--box` is given and `inaturalist` or `yaml` is running, a drawing dialog opens in your default browser so you can identify species and draw boxes interactively instead. `--no-dialog` skips this and leaves `objects` empty for you to fill in by hand afterward.
- `--lat <deg> --lon <deg>` overrides the coordinates (EXIF GPS, or whatever the dialog resolves) with an explicit value — useful for cameras without GPS. Both or neither must be given.
- Each cropped photo sent to iNaturalist is also saved locally to `scripts/usage/cropped-photos/<slug>-cropped.JPG` (additional organisms on the same photo get `-2`, `-3`, ... suffixes); that directory is already git-ignored. Pass `--no-save-crops` to skip this.
- Existing YAML is never overwritten (an `other:` EXIF block is appended if missing — re-run with `--only-yaml` to backfill it on older photos).
- Then edit `src/content/photos/<slug>.yaml`: set `tier` (S/A/B/C/D/E/F), `objects`, optional `notes`; `latitude`/`longitude` may be `null`. `camera`/`lens` are scaffolded from EXIF automatically and shown on the photo page; edit or clear them if EXIF got them wrong.
- Commit and push to `main` — Cloudflare deploys.

## Publishing a photo batch (CSV)

```
npm run publish-photo-csv -- <path-to-csv> [--no-save-crops] [--no-dialog] [--no-inaturalist|--no-r2|--no-yaml] [--only-inaturalist|--only-r2|--only-yaml]
```

Publishes every row in a CSV in one run: a drawing-dialog pass first (for any rows missing a `species`), then an unattended publish pass over all rows.

**Standard usage:**

```
npm run publish-photo-csv -- ~/photos/batch.csv
```

With `batch.csv`:

```csv
sourcePath,r2KeyPrefix,species,box,lat,lon
/home/me/photos/osprey-nest.jpg,ospreys,Pandion haliaetus,"0.1,0.2,0.4,0.6",,
/home/me/photos/unknown-bird.jpg,birds,,,,
/home/me/photos/sunset.jpg,landscapes,,,,
/home/me/photos/eagle.jpg,eagles,Haliaeetus leucocephalus,,38.9,-77.0
```

- `sourcePath`, `r2KeyPrefix` — **required**. Same meaning as the positional args to `publish-photo` (R2 key = `<r2KeyPrefix>/<filename>`, trailing slashes on the prefix are stripped).
- `species`, `box`, `lat`, `lon` — **optional**, same format and pairing rules as the `publish-photo` flags of the same name (one organism per row; `box` requires `species` in that row; `lat`/`lon` must both be set or both empty). Leave a cell **empty** (not `null`, not a space) to omit it.
- Rows with no `species` are queued into the same drawing dialog as `publish-photo` (skip with `--no-dialog`); other flags (`--no-save-crops`, `--no-<action>`/`--only-<action>`) apply to every row.
- Per-row failures don't stop the batch — a log of what failed and why is written to `scripts/usage/publish-photo-csv-<timestamp>.log`.
- Each row still scaffolds its own YAML — go edit `tier`/`notes` on each afterward, same as a single `publish-photo` run.

## iNaturalist sync

`npm run sync-inaturalist` refreshes observation data in `src/content/photos/`. It also runs daily at 13:00 UTC via `.github/workflows/sync-inaturalist.yml` (manual: Actions → *Sync iNaturalist* → Run workflow), which commits changes as `github-actions[bot]`. Needs the four `INATURALIST_*` repo secrets. Expect bot commits on the remote — pull before pushing.

## Deploy (Cloudflare git-connected)

- Auto-builds on push to `main`. Project root dir `site`, build `npm run build`, deploy `npx wrangler versions upload`.
- `wrangler.jsonc` (Worker name `nauticalhost`, assets `./dist`) is required for the deploy step.
- `PUBLIC_R2_BASE_URL` must be set as a **build** env var in Cloudflare, or photo image URLs silently break in production.

## Known gaps / next steps

Current state, so nobody has to rediscover it:

- **Widgets, phase 2:** per-account priority weighting for Balance Accounts
  (distribute unevenly on purpose) is deliberately deferred — today every
  account is filled toward the same waterline. For Definicon, three things
  are deliberately out of scope: boolean operations (union, difference,
  intersection) and the non-convex shapes they would unlock — stars, rings,
  cutouts; re-importing a downloaded YAML definition back into the widget; and
  more than one shape, plus text, gradients and patterns.
- **Compendium "Sort by Camera":** `camera`/`lens` are on `photoSchema` and
  shown on each photo's detail page, but the sort picker still offers only
  `date` and `tier` (`SORT_KEYS` in `src/lib/photo-sort.ts`).
- **Map pointer behavior needs a real browser.** `npm test` runs on happy-dom,
  which implements no layout, no hit-testing and no pointer capture, so "the
  wrong element received the pointer" cannot be expressed there — three such
  bugs in the Compendium map once shipped with a green, 100%-coverage suite.
  Marker clicks, the 3 px drag threshold and popup placement are covered by the
  opt-in probes in `../probes/` (`cd probes && npm run probe` against a running
  dev server) — a separate package, so nothing here depends on it. A probe must
  *move* the pointer a pixel or two between press and release: a click that
  never moves isn't a click a hand can make.
- **EXIF `other` backfill:** photos published before the `other:` catch-all
  existed don't have it. Re-run `npm run publish-photo -- <image> <prefix>
  --only-yaml` per photo to append it.

More detail: `README.md` (this directory). Agent instructions: `AGENTS.md`.
