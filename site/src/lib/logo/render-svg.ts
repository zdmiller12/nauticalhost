/**
 * Serialize cast geometry to an SVG string.
 *
 * Output carries **no `stroke` attributes at all**. Everything is a filled
 * path, because the casting step already turned the per-side strokes into
 * polygons — which is the only way per-side widths are expressible in SVG, and
 * which means this file and the canvas renderer draw identical geometry with
 * no stroke-scaling difference between them.
 */

import { renderDefinitionYaml, type LogoDefinition } from './definition';
import type { Point, Ring } from './geometry';
import type { Cell, LogoGeometry } from './stroke';

export interface Fill {
  color: string;
  opacity: number;
}

export interface RenderOptions {
  canvas: Fill & { size: number };
  definition: LogoDefinition;
  dissolveBand: boolean;
  interior: Fill;
}

/** Decimal places kept in path data: enough for a 1024px canvas, stable to diff. */
const PRECISION = 1000;

/**
 * User units to screen units: the origin moves from the canvas centre to the
 * top-left corner and **the y-axis flips**, because geometry is computed y-up
 * so that counter-clockwise is positive.
 *
 * Exported so the canvas renderer uses this exact conversion rather than its
 * own copy — a divergence here would make the preview disagree with the export.
 */
export function toScreen(point: Point, size: number): Point {
  return { x: size / 2 + point.x, y: size / 2 - point.y };
}

function coordinate(value: number): string {
  // `String` drops trailing zeros and renders -0 as 0, both of which keep the
  // output stable across runs.
  return String(Math.round(value * PRECISION) / PRECISION);
}

function subpath(ring: Ring, size: number): string {
  return `${ring.points
    .map((point, i) => {
      const { x, y } = toScreen(point, size);
      return `${i === 0 ? 'M' : 'L'}${coordinate(x)} ${coordinate(y)}`;
    })
    .join(' ')} Z`;
}

export function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function path(data: string, fill: Fill, evenOdd: boolean): string {
  const rule = evenOdd ? ' fill-rule="evenodd"' : '';
  return `<path d="${data}" fill="${escapeXml(fill.color)}" fill-opacity="${fill.opacity}"${rule}/>`;
}

function cellPath(cell: Cell, size: number): string {
  const ring = subpath(cell.ring, size);
  // Only the circle has a hole; two subpaths plus even-odd make it an annulus.
  if (cell.hole === undefined) return path(ring, cell.style, false);
  return path(`${ring} ${subpath(cell.hole, size)}`, cell.style, true);
}

export function renderSvg(geometry: LogoGeometry, options: RenderOptions): string {
  const { canvas, definition, dissolveBand, interior } = options;
  const { size } = canvas;

  // The exterior is not part of the geometry model: it is derived here as the
  // canvas rectangle with the outer boundary punched out, so it stays correct
  // after any transformation instead of needing to be transformed itself.
  const rectangle = `M0 0 L${size} 0 L${size} ${size} L0 ${size} Z`;
  const body = [path(`${rectangle} ${subpath(geometry.outer, size)}`, canvas, true)];
  body.push(path(subpath(geometry.interior, size), interior, false));

  if (dissolveBand) {
    // One feature instead of n cells, using side 0's style. This needs no
    // boolean operation: the dissolved band is exactly the two rings the cast
    // already produced.
    body.push(
      path(
        `${subpath(geometry.outer, size)} ${subpath(geometry.interior, size)}`,
        geometry.strokeCells[0].style,
        true,
      ),
    );
  } else {
    for (const cell of geometry.strokeCells) body.push(cellPath(cell, size));
  }

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" height="${size}" viewBox="0 0 ${size} ${size}" width="${size}">`,
    `<title>${escapeXml(definition.slug)}</title>`,
    `<desc>${escapeXml(definition.description)}</desc>`,
    `<metadata>${escapeXml(renderDefinitionYaml(definition))}</metadata>`,
    ...body,
    '</svg>',
    '',
  ].join('\n');
}
