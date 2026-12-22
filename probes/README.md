# `probes/` — real-browser checks

`site/`'s `npm test` runs on happy-dom, which implements **no layout, no
hit-testing and no pointer capture**. Events are dispatched programmatically to
whatever element a test names, so "the wrong element received the real pointer"
cannot be expressed there — and three bugs that all presented as *the map's
cluster pins aren't clickable* once shipped behind a green suite at 100%
per-file coverage.

These probes drive a real browser against a running dev server to ask the
questions that suite cannot. They are **not** a second unit suite and they do
not run in CI: they need a browser and a server, and they are slow.

## Running them

```
cd site && npm run dev          # in another shell; note the port it prints
cd probes && npm run probe      # all four
cd probes && npm run probe:jiggle
```

`PROBE_BASE_URL` overrides the server (default `http://localhost:4321`; Astro
picks 4322 if 4321 is taken, so check what `astro dev` printed).

Exit codes are distinct on purpose: **0** all checks passed, **1** a check
failed, **2** the probe could not run (no browser module, no dev server). "No
browser" is not evidence about the map.

## Dependencies are opt-in

This is a separate package that nothing else references — not an npm workspace,
not a dependency of `site/`. Installing or skipping it changes nothing about
`site/`'s install, its `astro build`, or its coverage gate (which includes only
`scripts/**` and `src/**` under `site/`).

`npm install` here pulls playwright and its chromium. You can skip even that:
`lib/harness.js` resolves a playwright module from, in order, `$PROBE_PLAYWRIGHT`,
this package's `node_modules`, then any copy already in the npx cache
(`~/.npm/_npx/*/node_modules/playwright`). A machine that has ever run `npx
playwright` can run these with nothing installed.

## The probes

| Probe | What it pins |
|---|---|
| `jiggle.js` | A press that drifts 0/1/2 px still clicks the marker and leaves it alive; a 5 px drag does not also click |
| `freeze.js` | Hover opens the place card, a click freezes it, the pointer leaving does not take it away, the popup clears its own marker, and borrowed cards go back |
| `placement.js` | A popup stays inside the stage from every corner — the stage is `overflow-hidden`, so a popup placed past an edge is simply gone |
| `pan.js` | Dragging pans both the Compendium map and the photo mini-map (they share `map-stage.ts`) |
| `style.js` | Computed presentation: marker cursor, stage cursor, and a frozen popup looking different from a hovered one |

## The rule these exist to enforce

**A probe must move the pointer between press and release.** Playwright's own
`click()` presses and releases at a single point; a human hand always moves a
pixel or two. During the original debugging, a probe that clicked without
moving reported success three times while the bug was untouched — the tool lied
by omission, which is worse than no tool.

`DRAG_THRESHOLD` in `site/src/scripts/map-stage.ts` is 3 px, and a gesture is a
click **or** a drag, never both. `jiggle.js` moves diagonally, so its travel is
`dx * sqrt(2)`: 0/1/2 px must click, 5 px must pan.

## Verifying a probe actually works

A probe that passes proves nothing until you have watched it fail. Reintroduce
the bug, run it, then revert. All three original bugs are reproducible as
one-line edits, and each is caught:

| Reintroduce | Edit | Caught by |
|---|---|---|
| Pan starts on any movement | `distance(point, origin) > 0` in `map-stage.ts` | `jiggle.js` — 1 px and 2 px fail, **0 px still passes** |
| Capture on every pointerdown | `stageEl.setPointerCapture(event.pointerId)` in the `pointerdown` handler | `jiggle.js` and `freeze.js` — "the click reaches the marker, not an ancestor" |
| Popup on the marker's centre | `POPUP_OFFSET = 0` in `map-popup.ts` | `freeze.js` — "placed clear of its own marker" only; the `elementFromPoint` check passes, because an unfrozen popup is `pointer-events: none` and hit-testing skips it |
| Placement checking only the far edge | drop `value >= 0` from `fits` in `map-popup-layout.ts` | `placement.js` — all four corners |
| Trusting the first measurement | drop the `ResizeObserver` re-place in `map-popup.ts` | `placement.js` — all four corners (the popup grows ~110px when its images land) |
| An overlay swallowing the pointer | drop `pointer-events-none` from the legend, or from the controls' wrapper, in `CompendiumMap.astro` | `placement.js` — top-left and bottom-right respectively; both were seen failing before the fix, not just after |
| The stage left scrolled | drop the `scroll` listener in `map-stage.ts` | `placement.js` — "refuses to stay scrolled" |

The two "still passes" notes in that table are the point of writing it down:
both are checks that look like they cover the bug and don't.

## Two traps this probe suite has already walked into

Worth knowing before trusting a measurement here:

- **The driver can scroll an `overflow-hidden` stage.** Hovering a marker
  whose box pokes past the stage edge makes Playwright scroll the stage to
  reveal it — no scrollbar exists, but it is still programmatically
  scrollable. Every viewport-relative measurement then shifts underneath you
  while the popup is placed perfectly. `placement.js` measures in the stage's
  own layout coordinates (`offsetLeft`/`offsetTop` against
  `clientWidth`/`clientHeight`) and resets the scroll, for exactly this.
- **Clicking the × leaves the pointer where the × was.** On a busy map that
  can be over another marker, which then hover-opens its own place card —
  correct behavior that reads as "the popup did not close". Check the frozen
  flag *before* moving, then step off the map before asking whether anything
  is open.

## Adding one

Use `lib/harness.js`: `runProbe(name, async (page, report) => …)` handles
browser lookup, the dev-server preflight, and the exit code. Call
`report.check(label, ok, detail)` — never just `console.log` an observation,
because an observation is a thing a tired human reads as a pass.
