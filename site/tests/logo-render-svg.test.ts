import { describe, it, expect } from 'vitest';
import type { LogoDefinition } from '../src/lib/logo/definition';
import type { Ring } from '../src/lib/logo/geometry';
import type { LogoGeometry } from '../src/lib/logo/stroke';
import {
  escapeXml,
  renderSvg,
  toScreen,
  type RenderOptions,
} from '../src/lib/logo/render-svg';

const ring = (...points: [number, number][]): Ring => ({
  points: points.map(([x, y]) => ({ x, y })),
});

const definition = (overrides: Partial<LogoDefinition> = {}): LogoDefinition => ({
  author: 'Zack Miller',
  date: '2026-11-30',
  definition: {
    canvas: { color: '#ffffff', opacity: 1, size: 100 },
    curveResolution: 0.25,
    dissolveBand: false,
    interior: { color: '#1e293b', opacity: 1 },
    shape: {
      circumradius: 40,
      sideStyles: [{ color: '#0f172a', opacity: 1, width: 4 }],
      sides: 1,
      vertexJoins: [],
    },
    transformations: [],
  },
  description: 'A test mark.',
  slug: 'test-mark',
  ...overrides,
});

const options = (overrides: Partial<RenderOptions> = {}): RenderOptions => ({
  canvas: { color: '#ffffff', opacity: 1, size: 100 },
  definition: definition(),
  dissolveBand: false,
  interior: { color: '#1e293b', opacity: 0.5 },
  ...overrides,
});

/** A square band with two distinctly styled cells, built by hand. */
const geometry = (): LogoGeometry => ({
  interior: ring([20, 20], [-20, 20], [-20, -20], [20, -20]),
  outer: ring([30, 30], [-30, 30], [-30, -30], [30, -30]),
  strokeCells: [
    {
      ring: ring([30, 30], [-30, 30], [-20, 20], [20, 20]),
      style: { color: '#aa0000', opacity: 1, width: 10 },
    },
    {
      ring: ring([-30, -30], [30, -30], [20, -20], [-20, -20]),
      style: { color: '#00bb00', opacity: 0.25, width: 10 },
    },
  ],
});

const circleGeometry = (): LogoGeometry => ({
  interior: ring([18, 0], [0, 18], [-18, 0], [0, -18]),
  outer: ring([22, 0], [0, 22], [-22, 0], [0, -22]),
  strokeCells: [
    {
      hole: ring([18, 0], [0, 18], [-18, 0], [0, -18]),
      ring: ring([22, 0], [0, 22], [-22, 0], [0, -22]),
      style: { color: '#334455', opacity: 1, width: 4 },
    },
  ],
});

const paths = (svg: string): string[] => svg.match(/<path [^>]*\/>/g) ?? [];

describe('toScreen', () => {
  it('moves the origin to the top-left and flips the y-axis', () => {
    expect(toScreen({ x: 0, y: 0 }, 100)).toEqual({ x: 50, y: 50 });
    // Positive y is up in user units, so it renders above the centre.
    expect(toScreen({ x: 0, y: 40 }, 100)).toEqual({ x: 50, y: 10 });
    expect(toScreen({ x: -10, y: -40 }, 100)).toEqual({ x: 40, y: 90 });
  });
});

describe('escapeXml', () => {
  it('escapes the five XML entities', () => {
    expect(escapeXml(`<b>&"'`)).toBe('&lt;b&gt;&amp;&quot;&apos;');
  });

  it('escapes ampersands before the entities it introduces', () => {
    expect(escapeXml('&lt;')).toBe('&amp;lt;');
  });

  it('leaves ordinary text alone', () => {
    expect(escapeXml('a test mark')).toBe('a test mark');
  });
});

describe('renderSvg', () => {
  it('carries no stroke attribute at all', () => {
    // The central claim of the casting design, made executable.
    const svg = renderSvg(geometry(), options());
    expect(svg).not.toMatch(/\sstroke(-[a-z]+)?=/);
  });

  it('sizes the canvas from the options', () => {
    const svg = renderSvg(geometry(), options());
    expect(svg).toContain('viewBox="0 0 100 100"');
    expect(svg).toContain('height="100"');
    expect(svg).toContain('width="100"');
    expect(svg).toContain('xmlns="http://www.w3.org/2000/svg"');
  });

  it('draws the exterior, then the interior, then the cells in order', () => {
    const drawn = paths(renderSvg(geometry(), options()));
    expect(drawn).toHaveLength(4);
    expect(drawn[0]).toContain('fill="#ffffff"');
    expect(drawn[1]).toContain('fill="#1e293b"');
    expect(drawn[2]).toContain('fill="#aa0000"');
    expect(drawn[3]).toContain('fill="#00bb00"');
  });

  it('punches the outer boundary out of the canvas rectangle', () => {
    const [exterior] = paths(renderSvg(geometry(), options()));
    expect(exterior).toContain('M0 0 L100 0 L100 100 L0 100 Z');
    expect(exterior).toContain('fill-rule="evenodd"');
    // The outer ring follows as a second subpath.
    expect(exterior).toContain('M80 20 L20 20 L20 80 L80 80 Z');
  });

  it('flips the y-axis in path data', () => {
    const [, interior] = paths(renderSvg(geometry(), options()));
    // Interior point (20, 20) is above-right of centre, so it renders at (70, 30).
    expect(interior).toContain('d="M70 30 L30 30 L30 70 L70 70 Z"');
  });

  it('carries opacity as fill-opacity', () => {
    const drawn = paths(renderSvg(geometry(), options()));
    expect(drawn[1]).toContain('fill-opacity="0.5"');
    expect(drawn[3]).toContain('fill-opacity="0.25"');
  });

  it('renders a fully transparent fill rather than omitting it', () => {
    const drawn = paths(
      renderSvg(geometry(), options({ interior: { color: '#000000', opacity: 0 } })),
    );
    expect(drawn[1]).toContain('fill-opacity="0"');
  });

  it('gives a cell with a hole two subpaths and an even-odd rule', () => {
    const drawn = paths(renderSvg(circleGeometry(), options()));
    const cell = drawn[drawn.length - 1];
    expect(cell).toContain('fill-rule="evenodd"');
    expect((cell.match(/M/g) ?? [])).toHaveLength(2);
  });

  it('gives a cell without a hole one subpath and no fill rule', () => {
    const drawn = paths(renderSvg(geometry(), options()));
    expect(drawn[2]).not.toContain('fill-rule');
    expect((drawn[2].match(/M/g) ?? [])).toHaveLength(1);
  });

  it('collapses the band into one feature when dissolved', () => {
    const drawn = paths(renderSvg(geometry(), options({ dissolveBand: true })));
    // Exterior, interior, and one band instead of two cells.
    expect(drawn).toHaveLength(3);
    const band = drawn[2];
    expect(band).toContain('fill="#aa0000"');
    expect(band).toContain('fill-rule="evenodd"');
    expect((band.match(/M/g) ?? [])).toHaveLength(2);
  });

  it('names the logo in a title and describes it in a desc', () => {
    const svg = renderSvg(geometry(), options());
    expect(svg).toContain('<title>test-mark</title>');
    expect(svg).toContain('<desc>A test mark.</desc>');
  });

  it('escapes the title and description', () => {
    const svg = renderSvg(
      geometry(),
      options({ definition: definition({ description: '<b>&bold</b>', slug: 'a-b' }) }),
    );
    expect(svg).toContain('<desc>&lt;b&gt;&amp;bold&lt;/b&gt;</desc>');
  });

  it('carries the definition as escaped YAML metadata', () => {
    const svg = renderSvg(geometry(), options());
    expect(svg).toContain('<metadata>');
    expect(svg).toContain('author: Zack Miller');
    expect(svg).toContain('slug: test-mark');
    // The YAML quotes colours, and those quotes must be escaped for XML.
    expect(svg).toContain('&quot;#ffffff&quot;');
    expect(svg).not.toMatch(/<metadata>[^<]*"/);
  });

  it('rounds coordinates to three decimals', () => {
    const thirds: LogoGeometry = {
      ...geometry(),
      interior: ring([1 / 3, 0], [-20, 20], [-20, -20]),
    };
    const [, interior] = paths(renderSvg(thirds, options()));
    expect(interior).toContain('M50.333 50');
  });

  it('renders no negative zero', () => {
    const svg = renderSvg(geometry(), options());
    expect(svg).not.toContain('-0 ');
    expect(svg).not.toContain('"-0');
  });

  it('ends with a newline', () => {
    expect(renderSvg(geometry(), options()).endsWith('</svg>\n')).toBe(true);
  });
});
