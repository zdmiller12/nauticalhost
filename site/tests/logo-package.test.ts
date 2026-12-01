import { describe, it, expect } from 'vitest';
import { PNG_SIGNATURE, pngChunk } from '../src/lib/logo/binary';
import { renderDefinitionYaml, type LogoDefinition } from '../src/lib/logo/definition';
import type { Ring } from '../src/lib/logo/geometry';
import {
  FAVICON_TARGETS,
  ICO_SIZES,
  PNG_SIZES,
  buildPackage,
  faviconLinksHtml,
  packagePaths,
  type RasterSize,
} from '../src/lib/logo/package';
import { renderSvg, type RenderOptions } from '../src/lib/logo/render-svg';
import type { LogoGeometry } from '../src/lib/logo/stroke';

const ring = (...points: [number, number][]): Ring => ({
  points: points.map(([x, y]) => ({ x, y })),
});

const definition = (): LogoDefinition => ({
  author: 'Zack Miller',
  date: '2026-11-30',
  definition: {
    canvas: { color: '#ffffff', opacity: 1, size: 100 },
    curveResolution: 0.25,
    dissolveBand: false,
    interior: { color: '#1e293b', opacity: 1 },
    shape: {
      circumradius: 30,
      sideStyles: Array.from({ length: 4 }, () => ({ color: '#0f172a', opacity: 1, width: 6 })),
      sides: 4,
      vertexJoins: Array.from({ length: 4 }, () => 'miter' as const),
    },
    transformations: [],
  },
  description: 'A test mark.',
  slug: 'hex-mark',
});

const options = (): RenderOptions => ({
  canvas: { color: '#ffffff', opacity: 1, size: 100 },
  definition: definition(),
  dissolveBand: false,
  interior: { color: '#1e293b', opacity: 1 },
});

const geometry = (): LogoGeometry => ({
  interior: ring([20, 20], [-20, 20], [-20, -20], [20, -20]),
  outer: ring([30, 30], [-30, 30], [-30, -30], [30, -30]),
  strokeCells: [
    {
      ring: ring([30, 30], [-30, 30], [-20, 20], [20, 20]),
      style: { color: '#aa0000', opacity: 1, width: 10 },
    },
  ],
});

/** A structurally valid PNG whose IHDR carries the requested dimensions. */
function fakePng(size: RasterSize): Uint8Array {
  const header = new Uint8Array(13);
  const view = new DataView(header.buffer);
  view.setUint32(0, size.width, false);
  view.setUint32(4, size.height, false);
  header[8] = 8;
  header[9] = 6;
  const parts = [
    PNG_SIGNATURE,
    pngChunk('IHDR', header),
    pngChunk('IDAT', new Uint8Array([1, 2, 3])),
    pngChunk('IEND', new Uint8Array(0)),
  ];
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const png = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    png.set(part, offset);
    offset += part.length;
  }
  return png;
}

function recordingRasterize(): { calls: RasterSize[]; rasterize: (size: RasterSize) => Promise<Uint8Array> } {
  const calls: RasterSize[] = [];
  return {
    calls,
    rasterize: async (size) => {
      calls.push(size);
      return fakePng(size);
    },
  };
}

const readU16 = (bytes: Uint8Array, offset: number): number =>
  bytes[offset] | (bytes[offset + 1] << 8);

const readU32 = (bytes: Uint8Array, offset: number): number =>
  (bytes[offset] |
    (bytes[offset + 1] << 8) |
    (bytes[offset + 2] << 16) |
    (bytes[offset + 3] << 24)) >>>
  0;

/** Read the archive back out of its central directory. */
function readZip(zip: Uint8Array): Map<string, Uint8Array> {
  const end = zip.length - 22;
  const count = readU16(zip, end + 8);
  let cursor = readU32(zip, end + 16);
  const files = new Map<string, Uint8Array>();
  for (let i = 0; i < count; i += 1) {
    const nameLength = readU16(zip, cursor + 28);
    const size = readU32(zip, cursor + 24);
    const localOffset = readU32(zip, cursor + 42);
    const name = new TextDecoder().decode(zip.slice(cursor + 46, cursor + 46 + nameLength));
    const localNameLength = readU16(zip, localOffset + 26);
    const start = localOffset + 30 + localNameLength;
    files.set(name, zip.slice(start, start + size));
    cursor += 46 + nameLength;
  }
  return files;
}

const now = new Date(2026, 10, 30, 14, 30, 10);

describe('FAVICON_TARGETS', () => {
  it('emits the twenty PNGs the favicons package does', () => {
    expect(FAVICON_TARGETS).toHaveLength(20);
    const names = FAVICON_TARGETS.map((target) => target.name);
    expect(names.filter((name) => name.startsWith('favicon-'))).toHaveLength(6);
    expect(names.filter((name) => name.startsWith('apple-touch-icon-'))).toHaveLength(10);
    expect(names.filter((name) => name.startsWith('mstile-'))).toHaveLength(4);
  });

  it('names exactly the expected files', () => {
    expect(FAVICON_TARGETS.map((target) => target.name).sort()).toEqual(
      [
        ...[57, 60, 72, 76, 114, 120, 144, 152, 167, 180].map(
          (size) => `apple-touch-icon-${size}x${size}.png`,
        ),
        ...[16, 32, 64, 96, 180, 196].map((size) => `favicon-${size}x${size}.png`),
        'mstile-310x150.png',
        ...[70, 270, 310].map((size) => `mstile-${size}x${size}.png`),
      ].sort(),
    );
  });

  it('has one non-square target, the wide tile', () => {
    const wide = FAVICON_TARGETS.filter((target) => target.width !== target.height);
    expect(wide).toHaveLength(1);
    expect(wide[0]).toEqual({ height: 150, name: 'mstile-310x150.png', width: 310 });
  });

  it('gives every target a positive size and a png name', () => {
    for (const target of FAVICON_TARGETS) {
      expect(target.width, target.name).toBeGreaterThan(0);
      expect(target.height, target.name).toBeGreaterThan(0);
      expect(target.name).toMatch(/\.png$/);
    }
  });

  it('offers a multi-size ico and three png sizes', () => {
    expect(ICO_SIZES).toEqual([16, 32, 48]);
    expect(PNG_SIZES).toEqual([256, 512, 1024]);
  });
});

describe('packagePaths', () => {
  it('lists every file in the archive', () => {
    const paths = packagePaths('hex-mark');
    // 20 favicon PNGs, the ico, the link snippet, 3 PNGs, the SVG, the YAML.
    expect(paths).toHaveLength(27);
  });

  it('puts each kind of file in its own folder', () => {
    const paths = packagePaths('hex-mark');
    expect(paths.filter((path) => path.startsWith('favicon/'))).toHaveLength(22);
    expect(paths).toContain('png/hex-mark-256.png');
    expect(paths).toContain('png/hex-mark-512.png');
    expect(paths).toContain('png/hex-mark-1024.png');
    expect(paths).toContain('svg/hex-mark.svg');
    expect(paths).toContain('hex-mark.yaml');
    expect(paths).toContain('favicon/favicon.ico');
    expect(paths).toContain('favicon/favicon-links.html');
  });

  it('is sorted, so the archive order is deterministic', () => {
    const paths = packagePaths('hex-mark');
    expect(paths).toEqual([...paths].sort((a, b) => a.localeCompare(b)));
  });

  it('holds no path that could escape the archive', () => {
    for (const path of packagePaths('hex-mark')) {
      expect(path).not.toContain('..');
      expect(path).not.toContain('\\');
      expect(path.startsWith('/')).toBe(false);
    }
  });

  it('names files from the slug', () => {
    expect(packagePaths('other-logo')).toContain('other-logo.yaml');
    expect(packagePaths('other-logo')).toContain('svg/other-logo.svg');
  });
});

describe('faviconLinksHtml', () => {
  it('links every standard favicon png', () => {
    const html = faviconLinksHtml();
    for (const size of [16, 32, 64, 96, 180, 196]) {
      expect(html).toContain(`href="/favicon-${size}x${size}.png"`);
    }
  });

  it('links every apple touch icon', () => {
    const html = faviconLinksHtml();
    for (const size of [57, 60, 72, 76, 114, 120, 144, 152, 167, 180]) {
      expect(html).toContain(`href="/apple-touch-icon-${size}x${size}.png"`);
      expect(html).toContain(`sizes="${size}x${size}"`);
    }
  });

  it('links the ico and the microsoft tile', () => {
    const html = faviconLinksHtml();
    expect(html).toContain('<link href="/favicon.ico" rel="shortcut icon">');
    expect(html).toContain('msapplication-TileImage');
    expect(html).toContain('msapplication-TileColor');
  });

  it('references neither a manifest nor a browserconfig', () => {
    // favicons does not emit either, and nor does this package.
    const html = faviconLinksHtml();
    expect(html).not.toContain('browserconfig');
    expect(html).not.toContain('webmanifest');
    expect(html).not.toContain('manifest');
  });
});

describe('buildPackage', () => {
  it('produces a zip archive', async () => {
    const { rasterize } = recordingRasterize();
    const zip = await buildPackage(geometry(), options(), rasterize, now);
    expect(readU32(zip, 0)).toBe(0x04034b50);
  });

  it('holds exactly the paths the manifest promises', async () => {
    const { rasterize } = recordingRasterize();
    const zip = await buildPackage(geometry(), options(), rasterize, now);
    expect([...readZip(zip).keys()].sort()).toEqual(packagePaths('hex-mark').sort());
  });

  it('rasterises once per distinct size, not once per file', async () => {
    const { calls, rasterize } = recordingRasterize();
    await buildPackage(geometry(), options(), rasterize, now);
    // Nineteen distinct favicon sizes (180x180 is listed twice), three PNG
    // sizes, and one extra for the ICO's 48 that the favicon set lacks.
    expect(calls).toHaveLength(23);
    const keys = calls.map((size) => `${size.width}x${size.height}`);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('asks for every size the archive needs', async () => {
    const { calls, rasterize } = recordingRasterize();
    await buildPackage(geometry(), options(), rasterize, now);
    const keys = new Set(calls.map((size) => `${size.width}x${size.height}`));
    for (const target of FAVICON_TARGETS) {
      expect(keys.has(`${target.width}x${target.height}`), target.name).toBe(true);
    }
    for (const size of [...PNG_SIZES, ...ICO_SIZES]) {
      expect(keys.has(`${size}x${size}`), String(size)).toBe(true);
    }
  });

  it('gives every standalone png the definition metadata', async () => {
    const { rasterize } = recordingRasterize();
    const zip = await buildPackage(geometry(), options(), rasterize, now);
    const files = readZip(zip);
    for (const path of [...packagePaths('hex-mark')].filter((name) => name.endsWith('.png'))) {
      const text = String.fromCharCode(...files.get(path)!);
      for (const keyword of ['Author', 'Creation Time', 'Description', 'Software', 'Title']) {
        expect(text, `${path} / ${keyword}`).toContain(keyword);
      }
      expect(text).toContain('Zack Miller');
      expect(text).toContain('hex-mark');
    }
  });

  it('leaves the ico payloads free of metadata', async () => {
    const { rasterize } = recordingRasterize();
    const zip = await buildPackage(geometry(), options(), rasterize, now);
    const ico = readZip(zip).get('favicon/favicon.ico')!;
    expect(String.fromCharCode(...ico)).not.toContain('Zack Miller');
  });

  it('builds the ico with one image per size', async () => {
    const { rasterize } = recordingRasterize();
    const zip = await buildPackage(geometry(), options(), rasterize, now);
    const ico = readZip(zip).get('favicon/favicon.ico')!;
    expect(readU16(ico, 4)).toBe(3);
    ICO_SIZES.forEach((size, index) => {
      expect(ico[6 + 16 * index]).toBe(size);
    });
  });

  it('stores the rendered svg', async () => {
    const { rasterize } = recordingRasterize();
    const zip = await buildPackage(geometry(), options(), rasterize, now);
    const svg = new TextDecoder().decode(readZip(zip).get('svg/hex-mark.svg')!);
    expect(svg).toBe(renderSvg(geometry(), options()));
  });

  it('stores the rendered definition', async () => {
    const { rasterize } = recordingRasterize();
    const zip = await buildPackage(geometry(), options(), rasterize, now);
    const yaml = new TextDecoder().decode(readZip(zip).get('hex-mark.yaml')!);
    expect(yaml).toBe(renderDefinitionYaml(definition()));
  });

  it('stores the favicon link snippet', async () => {
    const { rasterize } = recordingRasterize();
    const zip = await buildPackage(geometry(), options(), rasterize, now);
    const html = new TextDecoder().decode(readZip(zip).get('favicon/favicon-links.html')!);
    expect(html).toBe(faviconLinksHtml());
  });

  it('uses the given timestamp for every entry', async () => {
    const { rasterize } = recordingRasterize();
    const zip = await buildPackage(geometry(), options(), rasterize, now);
    const date = readU16(zip, 12);
    expect(date >>> 9).toBe(2026 - 1980);
    expect((date >>> 5) & 0xf).toBe(11);
  });

  it('is deterministic for a fixed timestamp', async () => {
    const first = await buildPackage(geometry(), options(), recordingRasterize().rasterize, now);
    const second = await buildPackage(geometry(), options(), recordingRasterize().rasterize, now);
    expect([...first]).toEqual([...second]);
  });
});
