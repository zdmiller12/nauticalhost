// Pure Web Mercator tile math for the photo mini-map. Nothing here touches
// the DOM: `src/scripts/photo-map.ts` owns the wiring, the same way
// `photo-viewer.ts` owns the wiring over `zoom.ts`.
//
// Two coordinate spaces appear throughout:
//   - *world pixels*, an origin-at-top-left square of `TILE_SIZE * 2^zoom` px
//     covering the whole globe at that zoom
//   - *stage pixels*, offsets from the top-left of the visible map element
// A `Point` is world pixels unless a parameter is named `offset`.

import type { Point, Size } from './zoom';

export interface LatLon {
  latitude: number;
  longitude: number;
}

export interface Tile {
  /** Stable per rendered slot, so panning reuses `<img>`s instead of refetching. */
  key: string;
  left: number;
  top: number;
  x: number;
  y: number;
  z: number;
}

export interface TileSource {
  attribution: string;
  href: string;
  template: string;
}

export const TILE_SIZE = 256;

// Mercator stretches toward the poles without bound, so every slippy map cuts
// it off at the latitude that makes the world exactly square.
const MERCATOR_LIMIT = 85.0511287798066;

export const OPENSTREETMAP: TileSource = {
  attribution: '© OpenStreetMap contributors',
  href: 'https://www.openstreetmap.org/copyright',
  template: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
};

// 13 matches the `#map=13` in `formatLocation`'s `mapUrl`, so the mini-map
// opens at the same scale as the OpenStreetMap link beside it. The maximum is
// deliberately low: coordinates are rounded to ~1km before they reach here
// (`COORDINATE_DECIMALS` in `photo-display.ts`), and zooming to street level
// would imply a precision the published data does not have.
export const DEFAULT_ZOOM = 13;
export const MAX_ZOOM = 14;
export const MIN_ZOOM = 2;

const worldSize = (zoom: number): number => TILE_SIZE * 2 ** zoom;

/** Positive remainder, unlike `%`, which keeps the sign of the dividend. */
const wrap = (value: number, span: number): number => ((value % span) + span) % span;

export const clampZoom = (zoom: number): number => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));

export function project(location: LatLon, zoom: number): Point {
  const world = worldSize(zoom);
  const latitude = Math.min(MERCATOR_LIMIT, Math.max(-MERCATOR_LIMIT, location.latitude));
  const phi = (latitude * Math.PI) / 180;
  return {
    x: ((location.longitude + 180) / 360) * world,
    y: ((1 - Math.log(Math.tan(phi) + 1 / Math.cos(phi)) / Math.PI) / 2) * world,
  };
}

/**
 * The tiles covering `viewport` when it is centered on `center`, in
 * column-major order with their stage-pixel offsets. Columns wrap around the
 * antimeridian; rows past the top or bottom of the world are dropped, since
 * there is no tile above the north pole to ask for.
 */
export function tileRange(center: Point, viewport: Size, zoom: number): Tile[] {
  const originX = center.x - viewport.width / 2;
  const originY = center.y - viewport.height / 2;
  const span = 2 ** zoom;
  const tiles: Tile[] = [];

  const firstColumn = Math.floor(originX / TILE_SIZE);
  const lastColumn = Math.ceil((originX + viewport.width) / TILE_SIZE) - 1;
  const firstRow = Math.floor(originY / TILE_SIZE);
  const lastRow = Math.ceil((originY + viewport.height) / TILE_SIZE) - 1;

  for (let column = firstColumn; column <= lastColumn; column++) {
    for (let row = firstRow; row <= lastRow; row++) {
      if (row < 0 || row >= span) continue;
      tiles.push({
        key: `${zoom}/${column}/${row}`,
        left: column * TILE_SIZE - originX,
        top: row * TILE_SIZE - originY,
        x: wrap(column, span),
        y: row,
        z: zoom,
      });
    }
  }
  return tiles;
}

/** Swapping tile hosts is a different `template`; nothing else changes. */
export const tileUrl = (tile: Tile, template: string = OPENSTREETMAP.template): string =>
  template.replace('{x}', String(tile.x)).replace('{y}', String(tile.y)).replace('{z}', String(tile.z));

/**
 * Keeps a panned center usable: horizontally the world repeats, so the center
 * wraps; vertically it does not, so the viewport is held inside the world (or
 * centered on it, when the viewport is the taller of the two).
 */
export function clampCenter(center: Point, viewport: Size, zoom: number): Point {
  const world = worldSize(zoom);
  const margin = viewport.height / 2;
  return {
    x: wrap(center.x, world),
    y: viewport.height >= world ? world / 2 : Math.min(world - margin, Math.max(margin, center.y)),
  };
}

/**
 * The world-pixel center at `nextZoom` that keeps whatever sits `offset` from
 * the stage center sitting there still. Pure point arithmetic on purpose: the
 * map stores its center in world pixels, so panning and zooming stay exact
 * rather than drifting through a `project`/`unproject` round trip.
 */
export function rescale(center: Point, zoom: number, nextZoom: number, offset: Point): Point {
  const factor = 2 ** (nextZoom - zoom);
  return {
    x: (center.x + offset.x) * factor - offset.x,
    y: (center.y + offset.y) * factor - offset.y,
  };
}

/** Where `location` falls in stage pixels, given the map's world-pixel center. */
export function screenOffset(location: LatLon, center: Point, viewport: Size, zoom: number): Point {
  const target = project(location, zoom);
  const world = worldSize(zoom);
  let dx = target.x - center.x;
  // Handle antimeridian wrapping: if the difference is very large negative,
  // the location is actually near the right edge, wrapped to the left
  if (dx < -world / 2) {
    dx += world;
  }
  return {
    x: dx + viewport.width / 2,
    y: target.y - center.y + viewport.height / 2,
  };
}

/**
 * The world-pixel center and the largest zoom that frames every location in
 * `viewport`. Clamped through `clampZoom`, so the privacy ceiling is respected
 * by construction rather than by a caller remembering to.
 *
 * Longitudes are framed as given rather than wrapped, so a set straddling the
 * antimeridian is framed the long way round: correct, just not minimal. Taking
 * the short way is real work for a collection that sits in one region, and a
 * wrong guess about which way round is "short" frames the wrong half of the
 * planet.
 *
 * An empty set has nothing to frame, so it yields the whole world rather than a
 * confident zoom onto the Gulf of Guinea.
 */
export function fitBounds(locations: LatLon[], viewport: Size): { center: Point; zoom: number } {
  if (locations.length === 0) {
    return { center: project({ latitude: 0, longitude: 0 }, MIN_ZOOM), zoom: MIN_ZOOM };
  }

  // Adjust longitudes for antimeridian crossing
  const lons = locations.map((l) => l.longitude);
  const minLon = Math.min(...lons);
  const maxLon = Math.max(...lons);
  const isAntimeridianCrossing = maxLon - minLon > 180;

  // Measure at zoom 0 and scale: the world doubles per zoom level, so a span
  // measured once answers the question at every zoom.
  const points = locations.map((location, i) => {
    let lon = location.longitude;
    if (isAntimeridianCrossing && lon < 0) {
      lon += 360;
    }
    return project({ ...location, longitude: lon }, 0);
  });

  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);

  // A zero span (one location, or several at one rounded coordinate) fits at
  // any zoom, so it takes the ceiling: Infinity clamps to MAX_ZOOM.
  const fitX = maxX > minX ? Math.log2(viewport.width / (maxX - minX)) : Infinity;
  const fitY = maxY > minY ? Math.log2(viewport.height / (maxY - minY)) : Infinity;
  const zoom = clampZoom(Math.floor(Math.min(fitX, fitY)));

  const scale = 2 ** zoom;
  return { center: { x: ((minX + maxX) / 2) * scale, y: ((minY + maxY) / 2) * scale }, zoom };
}
