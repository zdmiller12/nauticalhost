# Feature Request: Mini-Map on Photo Observation Pages

Add a small interactive map (pan/zoom, expandable) centered on each photo's
GPS coordinates, embedded on the photo observation page
(`src/pages/compendium/photos/[slug].astro`).

This picks up a design discussed in a brainstorming session on 2026-12-12
(branch `mini-map`) that was never implemented — the session ended right
after the design below was proposed, with no code written. Re-verify the
referenced files/exports still match current `main` before implementing,
since nothing landed from that session.

## Design from the 2026-12-12 session

- `src/lib/slippy-map.ts` — pure Web Mercator tile math (new, framework-free,
  same style as `src/lib/zoom.ts`).
- `src/scripts/photo-map.ts` — DOM wiring for pan/zoom/expand (new, same
  pattern as `src/scripts/photo-viewer.ts`: `initPhotoMap(root)` wiring one
  `[data-photo-map]`, returning a teardown).
- `src/components/PhotoMap.astro` — the component, rendering OSM tiles with
  attribution.
- One-line integration into `[slug].astro`, rendered alongside the existing
  `location` block (`formatLocation` in `src/lib/photo-display.ts`).
- `formatLocation` already rounds coordinates to 2 decimal places
  (`COORDINATE_DECIMALS`, ~1km) for privacy before returning `label`/`mapUrl`;
  export the rounded lat/lon themselves (not just the formatted label) so the
  map component can use the same privacy-rounded value rather than the raw
  `photo.data.latitude`/`longitude`.

## Notes

- Follow existing conventions: alphabetical field order in
  `site/CLAUDE.md`, 100% test coverage gate (`npm test`), and the existing
  `src/lib/zoom.ts` / `src/scripts/photo-viewer.ts` pattern (pure geometry
  module + DOM-wiring script) as the template for `slippy-map.ts` /
  `photo-map.ts`.
- Planned tests from the original session: `tests/slippy-map.test.ts`,
  `tests/photo-map.test.ts`.
- Confirm before building: does the map need live network tile fetches in
  tests (should be mocked), and should the map share the `expand` UX
  conventions of the photo viewer (full-window overlay) or use a simpler
  inline expand?
