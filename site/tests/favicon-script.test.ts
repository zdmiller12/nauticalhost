import { describe, it, expect } from 'vitest';
import { PNG_SIZE, generateFavicon, type FaviconIo } from '../scripts/lib/favicon';
import { ICO_SIZES } from '../src/lib/logo/package';
import { PNG_SIGNATURE } from '../src/lib/logo/binary';

/** Records what it was asked for, and hands back bytes a real encoder would. */
function recorder(): {
  binary: { path: string; body: Uint8Array }[];
  io: FaviconIo;
  rasterized: { size: number; svg: string }[];
  text: { contents: string; path: string }[];
} {
  const binary: { path: string; body: Uint8Array }[] = [];
  const rasterized: { size: number; svg: string }[] = [];
  const text: { contents: string; path: string }[] = [];
  return {
    binary,
    io: {
      rasterize: async (svg, size) => {
        rasterized.push({ size, svg });
        // A PNG signature plus a byte that identifies the size, which is what
        // lets the ICO assertions below tell the three rasters apart.
        return new Uint8Array([...PNG_SIGNATURE, size]);
      },
      writeBinaryFile: async (path, body) => {
        binary.push({ body, path });
      },
      writeFile: async (path, contents) => {
        text.push({ contents, path });
      },
    },
    rasterized,
    text,
  };
}

describe('generateFavicon', () => {
  it('writes the vector, the PNG and the ICO into the given directory', async () => {
    const { binary, io, text } = recorder();

    await expect(generateFavicon(io, 'public')).resolves.toEqual([
      'public/favicon.svg',
      'public/favicon.png',
      'public/favicon.ico',
    ]);
    expect(text.map((entry) => entry.path)).toEqual(['public/favicon.svg']);
    expect(binary.map((entry) => entry.path)).toEqual(['public/favicon.png', 'public/favicon.ico']);
  });

  it('rasterises every size from the one SVG it wrote', async () => {
    const { io, rasterized, text } = recorder();
    await generateFavicon(io, 'out');

    const svg = text[0]!.contents;
    expect(svg.startsWith('<svg')).toBe(true);
    // The vector on disk and every bitmap derived from it are the same
    // document, so they cannot disagree about what the mark looks like.
    expect(new Set(rasterized.map((call) => call.svg))).toEqual(new Set([svg]));
    expect(rasterized.map((call) => call.size)).toEqual([...ICO_SIZES, PNG_SIZE]);
  });

  it('offers the ICO the sizes browsers ask for, not one', async () => {
    const { binary, io } = recorder();
    await generateFavicon(io, 'out');

    const ico = binary.find((entry) => entry.path.endsWith('.ico'))!.body;
    // ICONDIR: reserved 0, type 1 (icon), then the image count.
    expect([ico[0], ico[1], ico[2], ico[3]]).toEqual([0, 0, 1, 0]);
    expect(ico[4]! + (ico[5]! << 8)).toBe(ICO_SIZES.length);
    // Each ICONDIRENTRY opens with its own width and height.
    expect(ICO_SIZES.map((_, i) => ico[6 + 16 * i])).toEqual([...ICO_SIZES]);
  });

  it('writes a standalone 32px PNG, which is what an SVG-less browser falls back to', async () => {
    const { binary, io } = recorder();
    await generateFavicon(io, 'out');

    const png = binary.find((entry) => entry.path.endsWith('.png'))!.body;
    expect(PNG_SIZE).toBe(32);
    expect(png.at(-1)).toBe(PNG_SIZE);
  });
});
