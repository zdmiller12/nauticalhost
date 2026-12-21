# Engineering tenets: defensive programming, and what the coverage gate was actually telling you

## The episode

While building the Compendium map, `src/scripts/compendium-map.ts` acquired a handful of
guards that any experienced programmer writes by reflex:

```ts
const color = colors.get(member.slug) ?? '#999';
height: stageEl?.clientHeight ?? 0,
const tiersEl = legendEl.querySelector('[data-legend-tiers]');
if (!tiersEl) return;
```

Every one of them failed the 100% per-file branch gate, and every one of them failed it for
the same reason: no reachable state exercises the fallback. `colors` is built by
`colorsBySlug(located, sortKey)` from the exact array the markers are drawn from, so
`colors.get(slug)` cannot miss. `stageEl` cannot be null at the point of use, because the
function already returned `null` if the query came back empty, and the stage was then
constructed from that element. The legend's sub-elements are fixed parts of one Astro
component's markup; they do not ship independently.

The resolution was to delete those branches and dereference directly, keeping one guard —
`if (!stage) return null`, reachable from markup that has a stage container but no zoom
buttons — with a test. The question is whether that was right, and what the principle is.

Short version: it was mostly right, the reasoning given for it was slightly wrong, and the
part that was wrong matters more than the part that was right.

## Two things both called defensive programming

The term covers two activities that share a syntax and share nothing else.

The first is **handling inputs you do not control**. EXIF blocks in JPEGs written by a
decade of different firmware. iNaturalist's API response. A content collection entry
someone hand-edited. A URL query parameter. A `clientWidth` read during a layout where the
element is `display: none`. These are values arriving across a trust boundary, where "trust"
means: is the shape of this value guaranteed by code you can read and change? If not, every
assumption you make about it is a hypothesis about someone else's system, and the guard is
how you record what you do when the hypothesis is false. This is engineering. It is often
the most important code in the module.

The second is **handling states your own code has already made impossible**. `colors.get(slug)
?? '#999'` is this. There is no external system involved. The map does not get its colours
from the network; it computes them, two statements earlier, from the same array it is now
iterating. The `??` is not handling an input, it is handling a hypothetical refactor — one
where someone changes `update()` to populate `colors` from a different source than `located`
and does not notice. Against that hypothetical, a grey pin is not a defence. It is a way of
not finding out.

The distinction is not "runtime vs. compile time" and it is not "external vs. internal". It
is about **who is responsible for the invariant**. If a third party is responsible, you check.
If you are responsible, checking is a way of pretending you are not — and the check makes you
*less* responsible, because now the broken invariant has a documented, plausible-looking
behaviour, and the bug ships as a visual oddity rather than a stack trace.

The cost side is real and often understated. Each unreachable guard is a sentence in the file
that says "this can happen". A reader who believes the file spends attention working out when.
On `compendium-map.ts`, which is 261 lines of dense DOM construction, six of those sentences
would have been lies, and the lies compound: the next person writing map code copies the
pattern because the existing code appears to establish that marker colours can be missing.

## A test you can run at the keyboard

Three questions, in order, about any value you are about to guard:

**Who produced this value, and can I read their code?** `colors` is produced by
`colorsBySlug` in `src/lib/map-legend.ts`, eighty lines away, in the same repo, under the
same tests. `photo.latitude` is produced by an EXIF parser reading a file a camera wrote.
Those are different situations and want different code. If the producer is in the repo, the
question is answerable; answer it instead of guarding.

**What reachable state makes it absent?** Not "could it conceivably be absent" — name the
state. For `if (!tiersEl) return`, the state is "a `[data-map-legend]` element exists but
contains no `[data-legend-tiers]`". Go look at `CompendiumMap.astro`. If no such markup
exists and nothing constructs that markup, you have not named a state, you have named a
mood. For `if (!stage) return null`, the state is nameable in one sentence — markup with a
stage container but no `[data-map-action="zoom-in"]` button — which is exactly why that one
survived and deserved to.

**If I am wrong about the answer, what happens?** This is the question that decides it, and
it is the one usually skipped. Being wrong about an unreachable branch means a `TypeError`
in a browser console on a personal photo site, discovered the next time you load the page.
Being wrong about an unreachable branch in a payments path means a dropped transaction.
Being wrong in a long-running job means losing an hour of work. Same syntax, three different
right answers.

The useful reframing: **a guard is an assertion by its author that a reachable state exists.**
`if (!tiersEl) return` asserts "legends without tier containers happen". That is a factual
claim about the system, and like any factual claim in code it should be checkable — which is
precisely what a branch-coverage gate does. It demands you exhibit the state you claimed
exists. If you cannot exhibit it, you did not know it existed; you were hedging. Writing a
test that constructs legend markup with the tiers element surgically removed does not
discharge the claim, it fakes it: the test documents a configuration the application cannot
produce, and it will outlive your memory of why you wrote it.

## The counter-argument, which is not weak

Deleting a guard trades a soft failure for a hard one. `colors.get(slug)!` on a slug that
somehow isn't in the map yields `undefined`, which assigned to `style.background` is a
silent no-op, or — in the `wedgeGradient` path — produces the string
`"undefined 0.000% 50.000%"` and an invalid `conic-gradient` that CSS discards whole. So the
marker renders transparent or unstyled. That is a louder failure than a grey pin but not a
loud one, and this is worth being precise about rather than assuming `!` gets you a crash.

The argument for preferring the loud version: **a silently substituted colour is an encoding
error the map cannot report.** The map's whole job is to encode date or tier as hue. A pin
that is grey because the data says grey and a pin that is grey because the lookup missed are
indistinguishable to the viewer, and the viewer is you, reading your own photo archive and
drawing conclusions from it. A visualization that can quietly lie about its encoding is worse
than one that visibly breaks, because the broken one tells you to go fix it.

Where that argument stops holding:

**Anything user-facing where the crash costs more than the wrong value.** If a missing colour
threw and took down the whole map render, the user loses the map to save one pin. That trade
is bad. Crash-only reasoning assumes a supervisor that restarts cheaply — a process manager,
a retry, a page reload. A client-side render has no supervisor; an exception mid-`draw()`
leaves half-constructed DOM and no recovery. This argues for keeping failures *scoped*, not
for making them silent: wrapping a per-marker failure so one bad marker doesn't kill the
render is defensible in a way that `?? '#999'` is not.

**Anything where failure loses work.** The EXIF backfill script and the iNaturalist sync are
the files in this repo where a mid-run crash costs something real — a half-posted
observation, a partially rewritten frontmatter block. Guards there are not noise even when
the state is "impossible", because the cost of being wrong about impossibility is asymmetric.
The orphan-duplicate hazard in the sync is exactly this shape.

**Anything with no error reporting.** A thrown exception is only loud if someone hears it.
This site has no client-side error reporting; a `TypeError` in a visitor's browser is not
observed by anyone. "Fail fast" silently degrades into "fail invisibly" without telemetry,
and that weakens the case for `!` in browser code specifically. It does not reverse it —
the grey pin is also unreported, and additionally wrong — but it means the benefit is
smaller than the slogan suggests.

This is genuinely contested among working programmers. The NASA/JPL and automotive-safety
tradition writes the fallback and treats an unreachable branch as cheap insurance; the
Erlang/Go-ish tradition treats an unreachable branch as a lie and crashes. Both ship
reliable software. The resolution is not that one school is right, it is that they operate
under different supervision models and different costs of a wrong answer.

## Where the stated reasoning breaks down

Two places.

First, `colors.get(cluster.slugs[0])!` is not actually guaranteed by the invariant as stated.
The claim is that `colors` is built from `located`, and clusters are built from `located`, so
every clustered slug is a key. True today. But it is an invariant that spans three functions
and holds only because `update()` assigns `colors` and recomputes clusters in a particular
order, and because `open()` mutates `fanned` without touching either. Nothing in the types or
the tests states that relationship. The gate forced the `??` out, which was right, but the
invariant it was hedging is real and now undocumented. Deleting a guard should transfer its
content somewhere, not discard it — a comment at the `colors` assignment saying "keyed by
every slug in `located`; markers and fans may only reference those" costs nothing and is the
thing a future refactor would read.

Second, the six `!`-suffixed `querySelector` calls in the legend block are the weakest part
of the file, and the gate did not catch that because `!` has no branch. They assert that a
`[data-map-legend]` element always contains six specific descendants. That is true of the
current Astro component and is not true of "an element matching `[data-map-legend]`", which
is the actual precondition the function's signature advertises. The honest version is not six
guards and not six `!`s, it is one check that either the legend is whole or the module
declines to initialize — which is exactly what the function already does, one line above, for
`stageEl`, `markersEl` and `legendEl`. The existing comment ("never independently absent once
`legendEl` itself exists, so they are asserted rather than re-guarded") is accurate about the
markup and still leaves a gap between what the function promises and what it checks.

## The tenets that actually bear on this

**Parse, don't validate.** The best guard is the one made unnecessary by a type. This file
already does it well: `isLocated` is a type predicate that narrows `BrowsePhoto` to
`LocatedPhoto & { latitude: number; longitude: number }`, so `located` is an array in which
coordinates are non-null *by construction*. Every downstream consumer — `clusterPoints`,
`fitBounds`, `project` — gets to skip the null check, not because someone decided to be
brave but because the state is unrepresentable. Notice the shape: one check at the boundary,
where untrusted data enters, producing a type that carries the proof forward. That is where
defensive code belongs, and it is why the interior of the module gets to be undefended. If
you want fewer guards, the move is almost never to delete them — it is to push them to the
edge and encode the result in a type.

**Invariant versus assumption.** An invariant is a property the code actively maintains and
you could point at the maintaining code. An assumption is a property that happens to hold.
"`located` contains only photos with coordinates" is an invariant — `update()` enforces it.
"`cluster.slugs` is never empty" is an assumption: `wedgeGradient` divides `100 /
members.length`, which is `Infinity` on an empty cluster, and nothing in the type
`Cluster { slugs: string[] }` prevents one. It holds because `clusterPoints` never emits an
empty cluster. That is a property of a different file, enforced by no signature. Guards
against violated *invariants* are noise. Assumptions are where the bugs live, and the fix is
usually to promote them — a non-empty type, a precondition assertion, or at minimum a comment
naming the upstream guarantee.

**Design by contract.** The docblock on `initCompendiumMap` ("Returns `null` when the root
lacks the stage or either element this module draws into") is a contract, and a good one: it
states the precondition, the failure mode, and matches `createMapStage`'s. Contracts are the
discipline that makes guard-deletion safe, because they put the obligation somewhere
explicit. Where a precondition can't be expressed in a type, an assertion is its executable
form — and the reason assertions sit awkwardly with a 100% branch gate is that
`assert(x)` *is* a branch. That is a real tension, not a solved problem. The common escape is
a dev-only assertion stripped from production builds and excluded from coverage, which keeps
the documentation value without the dead branch. Worth considering for the `colors`
invariant; probably overkill for this site.

**Offensive programming, and fail-fast.** The deliberate inverse of defensive: when an
impossible state appears, make it maximally conspicuous. `fitBounds` shows the restrained
version — rather than guarding a zero span, it lets `Math.log2` produce `Infinity` and clamps,
with a comment explaining that this is intended. A total function with a well-defined limit
beats a branch. That is the real target: not "crash harder", but arrange the arithmetic so
the degenerate case has a correct answer and needs no branch at all.

**Postel's law.** "Be conservative in what you send, liberal in what you accept" built a
working internet and is now largely repudiated for new protocol work — see RFC 9413. Liberal
acceptance means every implementation's accidental tolerances become the de facto spec,
divergence accumulates, and nobody can change anything. HTML's parsing rules are the
monument. The lesson that transfers: `?? '#999'` is Postel applied internally. It accepts a
malformed input (a slug not in the colour map) and invents a plausible output, and if anything
ever starts producing that input, the leniency guarantees you won't learn about it. Be liberal
at a boundary where you have no leverage over the sender; never be liberal toward yourself.

**YAGNI, for error handling specifically.** Speculative error handling is the least-examined
speculative code there is, because it wears the costume of caution. The same developer who
would reject an unused abstraction will write a retry loop for a failure mode nobody has
observed. Error paths are the least-tested, least-reviewed, most-likely-wrong code in any
codebase; adding them for hypothetical failures reliably adds bugs. Write the handler when you
have seen the failure, or when you can name the external system that will cause it.

## What the coverage gate is for

A 100% per-file branch gate is a superb dead-code detector and a poor correctness proof.

The proof side first, since it's the part people oversell: 100% coverage means every line ran,
not that any of it was checked. `drawLegend` can be fully covered by a test that constructs a
map, calls `update`, and asserts nothing about the gradient stops. Coverage measures execution,
not assertion. It cannot tell you the tier colours are assigned to the right tiers.

The detector side is the real value, and it is what fired here. The gate converted "this branch
is unreachable" from an opinion into a build failure. Without it, the `??` fallbacks ship, nobody
notices, and over two years the file accretes thirty of them; with it, each one has to be
defended the day it is written. For a solo developer with no reviewer, a mechanical reviewer that
asks "name the state" on every branch is worth real money. It is the main thing standing between
this codebase and reflex-driven hedging.

The cost is that the gate cannot tell a dead branch from an untested guard you genuinely want,
and it resolves that ambiguity the same way every time: delete, or write a fake test. Both are
sometimes wrong. A guard against a genuinely rare external condition — a malformed EXIF date, a
truncated API page — is hard to exercise and easy to delete under gate pressure, and deleting it
is a real regression that the gate will report as a pass. The gate pushes toward exactly one
failure mode: under-defending against inputs you don't control, because those branches are the
expensive ones to cover. On a file like `compendium-map.ts`, which has no external inputs, the
gate is nearly pure benefit. On `sync-inaturalist.ts` it needs a thumb on the scale, and
`/* v8 ignore next */` on a justified, commented guard is a better answer than a contrived test
or a deletion.

The practice that falls out: when the gate flags a branch, treat the message as "name the
reachable state." If you can, write the test — it was never a defensive branch, it was a feature
you forgot to test, which is what `if (!stage) return null` turned out to be. If you can't, delete
the branch and move its content into a comment, a type, or an assertion. What you should not do
is write a test that reaches the state by force. That test will pass forever, prove nothing, and
tell every future reader that the impossible happens here.
