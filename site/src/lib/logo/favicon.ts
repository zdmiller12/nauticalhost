/**
 * The site favicon: the nav's captain's wheel, as a standalone document.
 *
 * The tab icon used to be the old personal-library stamp, which meant the site
 * had two marks. It now has one — this emits the same `wheelPaths(WHEEL)`
 * geometry `Header.astro` renders inline, so the favicon cannot drift from the
 * banner. Change `WHEEL`, re-run `npm run generate-favicon`, and both move.
 *
 * Three things differ from the nav's copy, and only three. The paths carry a
 * literal colour rather than `currentColor`: a favicon is rendered outside any
 * document, so there is no inherited colour for `currentColor` to pick up and
 * it would resolve to black. The document declares its namespace, which an
 * inline SVG inherits from the HTML around it and a standalone file does not.
 * And it states `width`/`height` as well as the `viewBox`: a `viewBox` alone
 * leaves the intrinsic size to the renderer, and the rasteriser downstream
 * resolves that differently from a browser — which is how a vector mark ends
 * up as a blurry PNG. The `viewBox` still does the scaling.
 *
 * Rasterising is the caller's problem — see `scripts/lib/favicon.ts`. Turning
 * these paths into PNG bytes needs a real encoder, exactly as `package.ts`
 * found, so the one impure step is injected and everything here stays a string.
 */

import { WHEEL, wheelPaths, type WheelOptions } from './wheel';

/**
 * Clay, mirroring `--color-clay` in `global.css` — the colour the nav mark
 * already inherits from `text-clay`. A mid-tone warm red reads on a light and
 * a dark tab strip alike, which is why the mark is drawn in it rather than
 * being given a background plate to sit on.
 */
export const MARK_COLOR = '#a45539';

/**
 * The favicon as an SVG document.
 *
 * Throws rather than returning a result, for the reason `Header.astro` throws:
 * proportions bad enough to produce no geometry should stop the build, not
 * quietly ship a blank tab icon.
 */
export function faviconSvg(options: WheelOptions = WHEEL, color: string = MARK_COLOR): string {
  const wheel = wheelPaths(options);
  if (!wheel.ok) throw new Error(`The favicon mark could not be built: ${wheel.error}`);

  const paths = wheel.value
    .map((d) => `<path d="${d}" fill="${color}" fill-rule="evenodd"/>`)
    .join('');
  const side = options.canvas;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${side}" height="${side}" viewBox="0 0 ${side} ${side}">${paths}</svg>`;
}
