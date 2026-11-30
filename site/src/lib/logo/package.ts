/**
 * Assemble the download: every raster, the SVG, the favicon set, and the
 * definition file, zipped.
 *
 * Rasterisation is **injected**. Turning geometry into PNG bytes needs a real
 * canvas, which neither node nor happy-dom provides, so the browser supplies
 * that one function and the tests supply a fake. Everything else here — the
 * file manifest, the metadata, the ICO, the ZIP — is then fully testable, the
 * same split `resume-pdf.ts` uses for its builder.
 */

import { buildIco, buildZip, insertPngText, type PngTextEntry, type ZipEntry } from './binary';
import { renderDefinitionYaml } from './definition';
import { renderSvg, type RenderOptions } from './render-svg';
import type { LogoGeometry } from './stroke';

export interface RasterSize {
  height: number;
  width: number;
}

export interface RasterTarget extends RasterSize {
  name: string;
}

/** Dimensions in, PNG bytes out. Supplied by the browser; faked in tests. */
export type Rasterize = (size: RasterSize) => Promise<Uint8Array>;

const square = (name: (size: number) => string, sizes: number[]): RasterTarget[] =>
  sizes.map((size) => ({ height: size, name: name(size), width: size }));

/**
 * The favicon set `favicons.Favicons` emits: twenty PNGs, taken from that
 * package's own documentation, plus the ICO built below.
 *
 * `180x180` appears in both the standard and apple-touch lists, so these twenty
 * targets cover only nineteen distinct sizes.
 */
export const FAVICON_TARGETS: RasterTarget[] = [
  ...square((size) => `favicon-${size}x${size}.png`, [16, 32, 64, 96, 180, 196]),
  ...square(
    (size) => `apple-touch-icon-${size}x${size}.png`,
    [57, 60, 72, 76, 114, 120, 144, 152, 167, 180],
  ),
  ...square((size) => `mstile-${size}x${size}.png`, [70, 270, 310]),
  // The one non-square target in the whole package.
  { height: 150, name: 'mstile-310x150.png', width: 310 },
];

/**
 * A deliberate deviation from `favicons`, which writes a single 64x64 ICO.
 * Browsers choose from whatever the file offers, and these are the sizes they
 * actually ask for.
 */
export const ICO_SIZES: readonly number[] = [16, 32, 48];

/** Small, medium, large. */
export const PNG_SIZES: readonly number[] = [256, 512, 1024];

const SOFTWARE = 'nauticalhost — Define a Logo';

/**
 * The `<link>` and `<meta>` tags `favicons` emits alongside its images.
 *
 * Generated from the target lists above so the snippet cannot drift from the
 * files actually in the archive. No `browserconfig.xml` or `site.webmanifest`,
 * which `favicons` does not emit either.
 */
export function faviconLinksHtml(): string {
  const lines = [
    ...FAVICON_TARGETS.filter((target) => target.name.startsWith('favicon-')).map(
      (target) =>
        `<link href="/${target.name}" rel="icon" sizes="${target.width}x${target.height}" type="image/png">`,
    ),
    ...FAVICON_TARGETS.filter((target) => target.name.startsWith('apple-touch-icon-')).map(
      (target) =>
        `<link href="/${target.name}" rel="apple-touch-icon" sizes="${target.width}x${target.height}">`,
    ),
    '<link href="/favicon.ico" rel="shortcut icon">',
    '<meta content="/mstile-310x310.png" name="msapplication-TileImage">',
    '<meta content="#ffffff" name="msapplication-TileColor">',
  ];
  return `${lines.join('\n')}\n`;
}

/** Every path the archive holds, alphabetical, which is also its ZIP order. */
export function packagePaths(slug: string): string[] {
  return [
    ...FAVICON_TARGETS.map((target) => `favicon/${target.name}`),
    'favicon/favicon-links.html',
    'favicon/favicon.ico',
    ...PNG_SIZES.map((size) => `png/${slug}-${size}.png`),
    `svg/${slug}.svg`,
    `${slug}.yaml`,
  ].sort((a, b) => a.localeCompare(b));
}

/** The standard PNG text keywords, alphabetical. */
function metadata(options: RenderOptions): PngTextEntry[] {
  const { definition } = options;
  return [
    { keyword: 'Author', text: definition.author },
    { keyword: 'Creation Time', text: definition.date },
    { keyword: 'Description', text: definition.description },
    { keyword: 'Software', text: SOFTWARE },
    { keyword: 'Title', text: definition.slug },
  ];
}

export async function buildPackage(
  geometry: LogoGeometry,
  options: RenderOptions,
  rasterize: Rasterize,
  now: Date,
): Promise<Uint8Array> {
  const { definition } = options;
  const { slug } = definition;

  // One rasterisation per distinct size, however many files use it: the
  // favicon set repeats 180x180, and the ICO reuses two favicon sizes.
  const cache = new Map<string, Uint8Array>();
  const raster = async (size: RasterSize): Promise<Uint8Array> => {
    const key = `${size.width}x${size.height}`;
    const cached = cache.get(key);
    if (cached !== undefined) return cached;
    const bytes = await rasterize(size);
    cache.set(key, bytes);
    return bytes;
  };

  const text = metadata(options);
  const entries: ZipEntry[] = [];

  for (const target of FAVICON_TARGETS) {
    entries.push({
      bytes: insertPngText(await raster(target), text),
      path: `favicon/${target.name}`,
    });
  }

  for (const size of PNG_SIZES) {
    entries.push({
      bytes: insertPngText(await raster({ height: size, width: size }), text),
      path: `png/${slug}-${size}.png`,
    });
  }

  // The embedded PNGs carry no text chunks: nothing reads metadata out of an
  // ICO, and every byte there is multiplied by the number of sizes.
  const icoImages = [];
  for (const size of ICO_SIZES) {
    icoImages.push({ bytes: await raster({ height: size, width: size }), size });
  }

  entries.push(
    { bytes: new TextEncoder().encode(faviconLinksHtml()), path: 'favicon/favicon-links.html' },
    { bytes: buildIco(icoImages), path: 'favicon/favicon.ico' },
    { bytes: new TextEncoder().encode(renderSvg(geometry, options)), path: `svg/${slug}.svg` },
    { bytes: new TextEncoder().encode(renderDefinitionYaml(definition)), path: `${slug}.yaml` },
  );

  entries.sort((a, b) => a.path.localeCompare(b.path));
  return buildZip(entries, now);
}
