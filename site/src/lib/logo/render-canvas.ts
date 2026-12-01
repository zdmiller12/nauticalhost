/**
 * Serialize cast geometry to 2D canvas draw calls.
 *
 * The context arrives as a parameter rather than being created here, which is
 * what lets the preview draw to a real canvas, the exporter draw to an
 * offscreen one, and the tests draw to a recorder — happy-dom has no canvas
 * implementation at all, so a module that made its own would be untestable.
 *
 * Geometry and draw order match `render-svg.ts` exactly, including the y-flip,
 * which it imports rather than reimplements. What you preview is what you get.
 */

import type { Point, Ring } from './geometry';
import { toScreen, type Fill, type RenderOptions } from './render-svg';
import type { LogoGeometry } from './stroke';

export type { RenderOptions } from './render-svg';

export interface CanvasTarget {
  height: number;
  width: number;
}

export function drawLogo(
  context: CanvasRenderingContext2D,
  geometry: LogoGeometry,
  options: RenderOptions,
  target: CanvasTarget,
): void {
  const { canvas, dissolveBand, interior } = options;
  const { size } = canvas;

  // Fit the square logo into whatever the target is. Only `mstile-310x150` is
  // non-square, and there the smaller dimension governs and the logo centres,
  // which leaves the background colour filling the bars either side.
  const scale = Math.min(target.width, target.height) / size;
  const offsetX = (target.width - size * scale) / 2;
  const offsetY = (target.height - size * scale) / 2;

  const place = (point: Point): Point => {
    const screen = toScreen(point, size);
    return { x: offsetX + screen.x * scale, y: offsetY + screen.y * scale };
  };

  const trace = (ring: Ring): void => {
    ring.points.forEach((point, i) => {
      const { x, y } = place(point);
      if (i === 0) context.moveTo(x, y);
      else context.lineTo(x, y);
    });
    context.closePath();
  };

  const fillRings = (rings: Ring[], fill: Fill, rule: CanvasFillRule): void => {
    context.beginPath();
    for (const ring of rings) trace(ring);
    context.fillStyle = fill.color;
    context.globalAlpha = fill.opacity;
    context.fill(rule);
  };

  context.save();

  // The exterior covers the whole target — bars included — with the outer
  // boundary punched out. The hole matters: it is what makes a translucent
  // interior composite against the page, as it does in the SVG, rather than
  // against the background colour.
  context.beginPath();
  context.rect(0, 0, target.width, target.height);
  trace(geometry.outer);
  context.fillStyle = canvas.color;
  context.globalAlpha = canvas.opacity;
  context.fill('evenodd');

  fillRings([geometry.interior], interior, 'nonzero');

  if (dissolveBand) {
    fillRings([geometry.outer, geometry.interior], geometry.strokeCells[0].style, 'evenodd');
  } else {
    for (const cell of geometry.strokeCells) {
      if (cell.hole === undefined) fillRings([cell.ring], cell.style, 'nonzero');
      else fillRings([cell.ring, cell.hole], cell.style, 'evenodd');
    }
  }

  context.restore();
}
