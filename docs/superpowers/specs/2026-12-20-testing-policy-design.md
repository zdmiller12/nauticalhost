# Testing Policy — Design

## Goal

Keep what the 100%-per-file coverage gate is genuinely good at, and stop it from
deleting defensive code that should exist.

This design is a proposal, not a plan. It changes a repo-wide rule, so it needs
your approval before anything is implemented.

## What the gate does today

`vitest.config.ts` sets `thresholds: { 100: true, perFile: true }` over
`scripts/**/*.ts` and `src/**/*.ts`. Every file must reach 100% statements,
branches, functions and lines, or the whole run fails. `site/CLAUDE.md` permits
`/* v8 ignore */` only "for lines that would require really exiting the process
or exec'ing a real CLI."

## The evidence from the Map view build

Ten tasks produced four data points worth generalizing from.

**The gate earned its keep twice.** In Task 1 it caught a `render()` method
exposed on the map engine's interface that no consumer called — dead API surface,
removed. In Task 8 it caught six `?? '#999'` and `?.` guards against states the
surrounding code had already made impossible: `colors` is built by
`colorsBySlug(located, …)` from the very array the markers are drawn from, so
`colors.get(slug)` cannot miss. Both are real findings that a weaker gate would
have let through, and in both cases the right fix was deletion.

**It also pushed out a guard that should have stayed — in a disguised form.**
When those six guards went, the elements they protected were re-fetched with
`legendEl.querySelector(...)!`. The `!` asserts presence with **no branch for the
gate to check**, so an unverified claim replaced a checked one and coverage went
up. The gate did not catch this, because `!` is invisible to it. That is the
clearest signal that the gate shapes code rather than merely measuring it: under
pressure, a guard becomes an assertion, and the metric improves while the code
gets weaker. (It was later folded into a single all-or-nothing early return,
which is the honest form.)

**It is not a correctness proof, and this run proved it concretely.**
`src/scripts/compendium-map.ts` sat at **100% branch coverage with a live bug**:
`open()` passed a cluster centroid measured in world pixels at the current zoom
to `moveTo` together with `zoom + 1`. World pixels are zoom-dependent, so
"Zoom in to separate" would have zoomed in on a point ~4,500 px away — the Pacific
instead of Virginia. No branch was missing; a wrong *value* flowed through a
covered branch. The test that should have caught it passed a hardcoded
`{ x: 0, y: 0 }` centroid and asserted only that the marker count rose.

**The 100% requirement actively encourages the test that hid it.** Reaching a
branch is cheap; asserting the right thing about it is not. A gate that counts
only the former rewards tests which execute code without constraining it.

## The distinction the policy should encode

Not "internal versus external" — **who owns the invariant**.

- When the value's producer is code in this repo that you can read, and that code
  establishes the invariant, a guard is a claim about an unreachable state. Delete
  it. The gate is right.
- When the value crosses a **trust boundary** — a JSON payload parsed from the
  DOM, a URL query parameter, EXIF from a photo file, an iNaturalist API
  response, anything read off disk — the invariant is not yours to establish. A
  guard there is load-bearing, and no test can reach its failure path without
  fabricating input the type system says is impossible. The gate is wrong to
  demand one.

Today the policy has no way to say the second thing, so the pressure is always
toward deletion or toward `!`.

## Proposal

### 1. Keep the 100% per-file gate

It is doing real work. Do not lower it to 95%, and do not exempt `src/scripts/`.
A threshold below 100% silently stops being a dead-code detector, because the
slack absorbs exactly the findings it used to surface, and nobody reads a
coverage report to find the missing 5%.

### 2. Add one sanctioned escape hatch, with a mandatory justification

Extend the `CLAUDE.md` rule to permit:

```ts
/* v8 ignore next -- <the untrusted source being defended against> */
```

Allowed **only** where the guarded value crosses a trust boundary, and the
comment must name that boundary — `-- JSON payload from #photo-data`, not
`-- defensive`. A guard whose comment cannot name an untrusted source is a guard
against an impossible state, and the answer there remains deletion.

This is the smallest possible change: one existing mechanism, one new permitted
reason, and a comment that makes the author's claim reviewable.

### 3. Ban the `!` workaround in the same breath

A non-null assertion on a DOM query is the escape hatch without the paper trail.
The rule: either the element is required — in which case it belongs in an
all-or-nothing early return — or it is optional, in which case handle its
absence. `foo!` as a way to satisfy the gate is prohibited.

### 4. Close the correctness gap where it actually bites

The teleport bug was a coordinate-space confusion, and this repo is full of
coordinate spaces: latitude/longitude, world pixels, stage pixels, tile indices,
fractional ramp positions. Two cheap additions, in order of value:

- **Assert invariants, not branches, for every coordinate conversion.** A test
  that calls `toStage` and checks it returns *a number* is worthless; one that
  checks the world centre lands at the stage centre is a real constraint. Where a
  function converts between spaces, the test should state the law it obeys.
- **A mutation-testing spike on `src/lib/` only.** Stryker against the pure
  modules would have flagged the `{ x: 0, y: 0 }` test immediately, because
  mutating `open()`'s centroid argument would not have failed any test. Scope it
  to `src/lib/` because those modules are pure, fast, and where the arithmetic
  lives — running it over DOM wiring would cost far more and find less. **Spike
  first**: the output is an answer about whether it earns its runtime, not a
  commitment to keep it in CI.

### 5. Do not require a test per `||` operand

v8 counts a binary-expression branch as covered once the operand is *evaluated*,
not once both outcomes occur. So one all-or-nothing guard over nine elements needs
one fixture supplying all nine — not nine fixtures each omitting one. Writing
this down prevents a future contributor from "fixing" coverage with eight
contrived tests. This is already how the Map view's guard is covered; it just
isn't documented anywhere.

## What this explicitly does not do

- **No change to the threshold number.** 100% stays.
- **No per-directory exemptions.** They become dumping grounds.
- **No blanket permission for defensive code.** The default remains: a guard
  against your own code's established invariant is dead code. The hatch is narrow
  and must name its boundary.

## Open question for you

The one judgement I cannot make for you: **how much do you want the site to fail
loudly?** Deleting a guard converts a silent wrong-colour pin into a thrown
`TypeError`. On a static site with **no client-side error reporting**, a thrown
error in a map script means the map silently stops working and you only find out
by looking. That is a real argument for keeping some guards the gate would reject
— and it is an argument that disappears entirely the moment any error reporting
exists.

So the prior question may be whether you want a minimal error channel at all
(even just a `window.onerror` that logs somewhere you would see). If yes, fail-fast
is clearly right and this policy is complete as written. If no, I would add a
third permitted hatch for user-facing render paths, on the grounds that an
unstyled pin beats a dead map.

See `docs/notes/engineering-tenets.md` for the longer argument behind the
trust-boundary distinction, including where this reasoning is contested.
