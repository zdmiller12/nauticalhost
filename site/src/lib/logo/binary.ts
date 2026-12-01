/**
 * Binary container writers: CRC32, PNG `tEXt` splicing, ICO, and ZIP.
 *
 * Pure functions over `Uint8Array` with no DOM dependency, so every byte
 * layout here is testable against known-value fixtures.
 *
 * Hand-rolling the ZIP costs very little because all three containers need the
 * same CRC32, and because everything is built in memory: sizes and checksums
 * are known before a header is written, so no data descriptors are needed. No
 * ZIP64 either — a logo package is kilobytes, not gigabytes.
 *
 * **Byte order is not uniform.** ZIP and ICO are little-endian; PNG chunk
 * lengths and CRCs are big-endian. The two are kept in separate helpers below
 * rather than one parameterised writer, so a call site cannot pick the wrong one.
 */

export interface IcoImage {
  /** A complete PNG. Every browser in scope reads PNG-in-ICO. */
  bytes: Uint8Array;
  size: number;
}

export interface PngTextEntry {
  keyword: string;
  text: string;
}

export interface ZipEntry {
  bytes: Uint8Array;
  path: string;
}

export const PNG_SIGNATURE = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);

/** PNG caps a `tEXt` keyword at 79 bytes. */
const KEYWORD_MAX = 79;

/** The DOS epoch a ZIP timestamp counts from. */
const DOS_EPOCH_YEAR = 1980;

let crcTable: Uint32Array | undefined;

function table(): Uint32Array {
  if (crcTable !== undefined) return crcTable;
  const built = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let bit = 0; bit < 8; bit += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    built[n] = c >>> 0;
  }
  crcTable = built;
  return built;
}

/** CRC-32 as IEEE 802.3 defines it, shared by the PNG and ZIP writers. */
export function crc32(bytes: Uint8Array): number {
  const lookup = table();
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc = lookup[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/** A little-endian accumulator, for ZIP and ICO. */
function writer(): {
  bytes: number[];
  raw: (data: ArrayLike<number>) => void;
  u16: (value: number) => void;
  u32: (value: number) => void;
  u8: (value: number) => void;
} {
  const bytes: number[] = [];
  return {
    bytes,
    raw: (data) => {
      for (let i = 0; i < data.length; i += 1) bytes.push(data[i]);
    },
    u16: (value) => bytes.push(value & 0xff, (value >>> 8) & 0xff),
    u32: (value) =>
      bytes.push(value & 0xff, (value >>> 8) & 0xff, (value >>> 16) & 0xff, (value >>> 24) & 0xff),
    u8: (value) => bytes.push(value & 0xff),
  };
}

const utf8 = (text: string): Uint8Array => new TextEncoder().encode(text);

/**
 * Latin-1, which is what PNG `tEXt` carries. Characters outside it become `?`;
 * representing them would mean switching to `iTXt` and a compression flag for
 * metadata nothing reads programmatically.
 */
function latin1(text: string): Uint8Array {
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    bytes[i] = code > 0xff ? 0x3f : code;
  }
  return bytes;
}

/** One PNG chunk: big-endian length, type, data, then big-endian CRC of both. */
export function pngChunk(type: string, data: Uint8Array): Uint8Array {
  const typeBytes = latin1(type);
  const chunk = new Uint8Array(12 + data.length);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, data.length, false);
  chunk.set(typeBytes, 4);
  chunk.set(data, 8);
  const covered = new Uint8Array(4 + data.length);
  covered.set(typeBytes, 0);
  covered.set(data, 4);
  view.setUint32(8 + data.length, crc32(covered), false);
  return chunk;
}

function concat(parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const joined = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    joined.set(part, offset);
    offset += part.length;
  }
  return joined;
}

/**
 * Splice `tEXt` chunks into a PNG, immediately after `IHDR`.
 *
 * The position matters: `tEXt` is only legal after the header, and putting it
 * before `IDAT` keeps the metadata readable without decoding the image.
 */
export function insertPngText(png: Uint8Array, entries: PngTextEntry[]): Uint8Array {
  if (png.length < PNG_SIGNATURE.length + 12) {
    throw new Error('Not a PNG: too short to hold a signature and one chunk.');
  }
  for (let i = 0; i < PNG_SIGNATURE.length; i += 1) {
    if (png[i] !== PNG_SIGNATURE[i]) throw new Error('Not a PNG: bad signature.');
  }

  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  const headerLength = view.getUint32(PNG_SIGNATURE.length, false);
  const type = String.fromCharCode(...png.slice(12, 16));
  if (type !== 'IHDR') throw new Error(`Not a PNG: first chunk is ${type}, not IHDR.`);
  // signature + length + type + data + crc
  const headerEnd = PNG_SIGNATURE.length + 12 + headerLength;

  const chunks = entries.map(({ keyword, text }) => {
    const keywordBytes = latin1(keyword);
    if (keywordBytes.length === 0 || keywordBytes.length > KEYWORD_MAX) {
      throw new Error(`A PNG text keyword must be 1 to ${KEYWORD_MAX} bytes: "${keyword}".`);
    }
    const textBytes = latin1(text);
    const data = new Uint8Array(keywordBytes.length + 1 + textBytes.length);
    data.set(keywordBytes, 0);
    data[keywordBytes.length] = 0;
    data.set(textBytes, keywordBytes.length + 1);
    return pngChunk('tEXt', data);
  });

  return concat([png.slice(0, headerEnd), ...chunks, png.slice(headerEnd)]);
}

/**
 * An ICO containing one PNG per size.
 *
 * A deliberate deviation from the `favicons` package, which writes a single
 * 64x64: browsers pick from whatever sizes the file offers, so offering 16, 32,
 * and 48 gives better results at the sizes they actually use.
 */
export function buildIco(images: IcoImage[]): Uint8Array {
  if (images.length === 0) throw new Error('An ICO needs at least one image.');
  for (const { size } of images) {
    if (!Number.isInteger(size) || size < 1 || size > 256) {
      throw new Error(`An ICO image must be 1 to 256 pixels square, got ${size}.`);
    }
  }

  const out = writer();
  // ICONDIR
  out.u16(0);
  out.u16(1);
  out.u16(images.length);

  let offset = 6 + 16 * images.length;
  for (const { bytes, size } of images) {
    // ICONDIRENTRY. A dimension of 256 is written as 0.
    out.u8(size === 256 ? 0 : size);
    out.u8(size === 256 ? 0 : size);
    out.u8(0);
    out.u8(0);
    out.u16(1);
    out.u16(32);
    out.u32(bytes.length);
    out.u32(offset);
    offset += bytes.length;
  }
  for (const { bytes } of images) out.raw(bytes);
  return Uint8Array.from(out.bytes);
}

/** MS-DOS packed time and date, which is all a ZIP header carries. */
function dosStamp(now: Date): { date: number; time: number } {
  const year = Math.max(DOS_EPOCH_YEAR, now.getFullYear());
  return {
    date: ((year - DOS_EPOCH_YEAR) << 9) | ((now.getMonth() + 1) << 5) | now.getDate(),
    // Two-second resolution is all the format has.
    time: (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1),
  };
}

/**
 * A ZIP archive, stored rather than deflated.
 *
 * Method 0 is deliberate: the PNGs are already compressed, and the SVG and
 * YAML are small enough that a hand-rolled deflate would buy nothing. Paths are
 * ASCII by construction — the slug is validated kebab-case — so no UTF-8 flag
 * is needed.
 */
export function buildZip(entries: ZipEntry[], now: Date): Uint8Array {
  const { date, time } = dosStamp(now);
  const locals = writer();
  const central = writer();
  const offsets: number[] = [];

  for (const { bytes, path } of entries) {
    const name = utf8(path);
    const checksum = crc32(bytes);
    offsets.push(locals.bytes.length);

    locals.u32(0x04034b50);
    locals.u16(20);
    locals.u16(0);
    locals.u16(0);
    locals.u16(time);
    locals.u16(date);
    locals.u32(checksum);
    locals.u32(bytes.length);
    locals.u32(bytes.length);
    locals.u16(name.length);
    locals.u16(0);
    locals.raw(name);
    locals.raw(bytes);
  }

  entries.forEach(({ bytes, path }, index) => {
    const name = utf8(path);
    central.u32(0x02014b50);
    central.u16(20);
    central.u16(20);
    central.u16(0);
    central.u16(0);
    central.u16(time);
    central.u16(date);
    central.u32(crc32(bytes));
    central.u32(bytes.length);
    central.u32(bytes.length);
    central.u16(name.length);
    central.u16(0);
    central.u16(0);
    central.u16(0);
    central.u16(0);
    central.u32(0);
    central.u32(offsets[index]);
    central.raw(name);
  });

  const end = writer();
  end.u32(0x06054b50);
  end.u16(0);
  end.u16(0);
  end.u16(entries.length);
  end.u16(entries.length);
  end.u32(central.bytes.length);
  end.u32(locals.bytes.length);
  end.u16(0);

  return Uint8Array.from([...locals.bytes, ...central.bytes, ...end.bytes]);
}
