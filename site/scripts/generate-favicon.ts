import { writeFile } from 'node:fs/promises';
import sharp from 'sharp';
import { generateFavicon } from './lib/favicon';

/* v8 ignore start -- CLI bootstrap; only runs when this file is executed directly */
if (import.meta.url === `file://${process.argv[1]}`) {
  generateFavicon(
    {
      // Rendered at the document's own 1024 and resampled down, rather than
      // rasterised straight at 16: a wheel has eight handles and a hollow rim,
      // and at tab size the only thing keeping those legible is the greyscale
      // a downscale produces. Drawing it directly at 16px aliases them away.
      rasterize: async (svg, size) =>
        new Uint8Array(await sharp(Buffer.from(svg)).resize(size, size).png().toBuffer()),
      writeBinaryFile: (path, body) => writeFile(path, body),
      writeFile: (path, contents) => writeFile(path, contents, 'utf-8'),
    },
    'public',
  )
    .then((paths) => {
      console.log(`Wrote the site mark to ${paths.join(', ')}.`);
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
/* v8 ignore stop */
