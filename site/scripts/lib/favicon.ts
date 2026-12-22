/**
 * Write the favicon set from the site mark.
 *
 * Nothing here is generated at request time: Astro serves `public/` verbatim,
 * so the three files are produced by running this and committed alongside the
 * wheel they came from. Re-run it whenever `WHEEL` changes.
 *
 * Rasterisation is **injected**, for the reason `src/lib/logo/package.ts` gives
 * — turning paths into PNG bytes needs a real encoder, which neither node nor
 * happy-dom has on its own. The real wiring hands this sharp; the tests hand it
 * a fake and get to check the manifest, the ICO assembly and the sizes without
 * encoding anything.
 */

import { buildIco, type IcoImage } from '../../src/lib/logo/binary';
import { faviconSvg } from '../../src/lib/logo/favicon';
import { ICO_SIZES } from '../../src/lib/logo/package';

/** The PNG a browser reaches for when it ignores the SVG. */
export const PNG_SIZE = 32;

export interface FaviconIo {
  /** An SVG document and a square edge in, PNG bytes out. */
  rasterize: (svg: string, size: number) => Promise<Uint8Array>;
  writeBinaryFile: (path: string, body: Uint8Array) => Promise<void>;
  writeFile: (path: string, contents: string) => Promise<void>;
}

/**
 * Writes `favicon.svg`, `favicon.png` and `favicon.ico` into `dir`, and
 * returns the paths written in the order they were written.
 *
 * The ICO carries 16, 32 and 48 rather than one size, which is the same
 * `ICO_SIZES` choice the logo widget's own download makes — browsers pick from
 * what the file offers, so offering the sizes they ask for beats offering one.
 */
export async function generateFavicon(io: FaviconIo, dir: string): Promise<string[]> {
  const svg = faviconSvg();

  // Every raster comes from this one document, so the vector and the bitmaps
  // can never disagree about what the mark looks like.
  const rasters = await Promise.all(
    ICO_SIZES.map(async (size): Promise<IcoImage> => ({ bytes: await io.rasterize(svg, size), size })),
  );

  const svgPath = `${dir}/favicon.svg`;
  const pngPath = `${dir}/favicon.png`;
  const icoPath = `${dir}/favicon.ico`;

  await io.writeFile(svgPath, svg);
  await io.writeBinaryFile(pngPath, await io.rasterize(svg, PNG_SIZE));
  await io.writeBinaryFile(icoPath, buildIco(rasters));

  return [svgPath, pngPath, icoPath];
}
