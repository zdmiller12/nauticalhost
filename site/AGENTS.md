## Project conventions

- **Tests gate at 100%.** `npm test` enforces a per-file 100% threshold
  (statements/branches/functions/lines) over `scripts/` and `src/` — one
  undertested file fails the whole run. New code needs tests in the same change.
  Use a narrow `/* v8 ignore */` only for lines that would require really
  exiting the process or exec'ing a real CLI.
- **Object and schema fields are ordered alphabetically** (see
  `src/content/schema.ts`, `src/lib/balance-accounts.ts`). Keep new fields in
  alphabetical position rather than appending them.
- **Money is integer minor units.** Never hold a currency amount in a float;
  see `src/lib/balance-accounts.ts`.
- **Published coordinates are rounded, and the map must not out-zoom them.**
  `formatLocation` (`src/lib/photo-display.ts`) rounds to
  `COORDINATE_DECIMALS` (~1km) and returns `latitude`/`longitude` alongside the
  label; `PhotoMap.astro` takes those, never `photo.data.latitude`. `MAX_ZOOM`
  in `src/lib/slippy-map.ts` is capped for the same reason — raising it would
  imply a precision the published data does not have.
- **Every page shares one measure, and one left edge.** `BaseLayout` is
  `max-w-3xl` and takes no width option; the nav starts on the same line. A
  page that needs more room borrows the left margin (see the Widgets
  sidebar's `gutter:absolute gutter:right-full`), never a wider column — and
  when the margin is too narrow to borrow, the borrower stacks *above* the
  content rather than beside it, so the line never moves.
- **Widgets are registry-driven.** A widget is an entry in `WIDGETS`
  (`src/lib/widgets.ts`) plus a `WidgetPanel` block plus its own
  `src/scripts/widget-<id>.ts` that `widgets-client.ts` calls;
  `WidgetPanel.astro` throws at build time on an unregistered id.
- **Numeric widget inputs are a linked pair.** A number input plus a slider
  showing its own end labels, built by `NumericField.astro` or
  `createNumericField` (`src/lib/numeric-field.ts`) and never by hand. Only the
  number input declares `min`/`max`/`step`; read and listen to it, not the
  slider. Propagating one control's value to others must write the sibling
  controls in place — re-rendering the rows kills an in-progress drag.
- **Help is a `HelpTip`, and its visual is generated.** Explanations go in
  `HelpTip.astro` (dismissals live in `src/lib/help-tip.ts`); any diagram
  inside one is built at build time by the same function the widget runs, never
  drawn by hand. A transformation's diagram and prose come from its own `demo`
  and `whenToUse` fields in `catalog.ts`.
- **The nav's captain's wheel is generated, not drawn.** `src/lib/logo/wheel.ts`
  stacks six logo-widget definitions; it has no hand-written path data. Change
  its proportions through `WHEEL`, and let the build fail rather than ship an
  empty nav.
- **The favicon is that same wheel.** `public/favicon.{svg,png,ico}` are built
  from `wheelPaths(WHEEL)` by `npm run generate-favicon`
  (`src/lib/logo/favicon.ts` for the document, `scripts/lib/favicon.ts` for the
  set) and committed. `astro build` does not regenerate them, so a change to
  `WHEEL` moves the nav immediately and the tab icon only once you re-run that.
  Rasterising is injected, the way `src/lib/logo/package.ts` does it.
- **A link that starts a line needs an explicit `{' '}` before it.** Astro drops
  the newline between a text node and the element that follows it; `about.astro`
  rendered "posted toiNaturalist" for that reason from #6 until it was caught in
  a browser. Check the built HTML, not the source, when prose runs into a link.
- **`src/data/social-links.ts` is the only social list.** The footer renders it
  as text, `/personal` renders it as brand-colored pills, `/professional` picks
  LinkedIn out of it. A link's `brandColor` goes through an inline `style`, not
  a `bg-[...]` class — Tailwind only emits utilities it sees as literal strings,
  so an interpolated class renders no background at all.
- **`/professional` is just a LinkedIn link.** It was a full résumé/experience
  page before, but that would have ended up duplicating the LinkedIn profile,
  so it was replaced with a link out, sourced from `src/data/social-links.ts`.

Orientation for the whole site — layout, commands, publishing flows, and the
current list of known gaps — is in `USER_GUIDE.md`, with longer-form detail in
`README.md`.

## Development

When starting the dev server, use background mode:

```
astro dev --background
```

Manage the background server with `astro dev stop`, `astro dev status`, and `astro dev logs`.

## Documentation

Full documentation: https://docs.astro.build

Consult these guides before working on related tasks:

- [Adding pages, dynamic routes, or middleware](https://docs.astro.build/en/guides/routing/)
- [Working with Astro components](https://docs.astro.build/en/basics/astro-components/)
- [Using React, Vue, Svelte, or other framework components](https://docs.astro.build/en/guides/framework-components/)
- [Adding or managing content](https://docs.astro.build/en/guides/content-collections/)
- [Adding styles or using Tailwind](https://docs.astro.build/en/guides/styling/)
- [Supporting multiple languages](https://docs.astro.build/en/guides/internationalization/)
