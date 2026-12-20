import { describe, it, expect } from 'vitest';
import {
  DEFAULT_ZOOM,
  MAX_ZOOM,
  MIN_ZOOM,
  OPENSTREETMAP,
  TILE_SIZE,
  clampCenter,
  clampZoom,
  fitBounds,
  project,
  rescale,
  screenOffset,
  tileRange,
  tileUrl,
} from '../src/lib/slippy-map';

// The Mercator projection is undefined at the poles, so every slippy map cuts
// it off at the latitude that makes the world exactly square.
const MERCATOR_LIMIT = 85.0511287798066;
const NULL_ISLAND = { latitude: 0, longitude: 0 };

describe('project', () => {
  it('puts Null Island at the center of the single zoom-0 tile', () => {
    expect(project(NULL_ISLAND, 0)).toEqual({ x: 128, y: 128 });
  });

  it('puts the antimeridian on both edges of the world', () => {
    expect(project({ latitude: 0, longitude: 180 }, 0).x).toBeCloseTo(256);
    expect(project({ latitude: 0, longitude: -180 }, 0).x).toBeCloseTo(0);
  });

  it('quadruples the world size every two zoom levels', () => {
    expect(project(NULL_ISLAND, 2)).toEqual({ x: 512, y: 512 });
  });

  it('clamps latitudes past the Mercator limit instead of returning Infinity', () => {
    expect(project({ latitude: 89, longitude: 0 }, 0)).toEqual(project({ latitude: MERCATOR_LIMIT, longitude: 0 }, 0));
    expect(project({ latitude: -89, longitude: 0 }, 0)).toEqual(project({ latitude: -MERCATOR_LIMIT, longitude: 0 }, 0));
  });

  it('maps the clamped limits to the top and bottom of the world', () => {
    expect(project({ latitude: MERCATOR_LIMIT, longitude: 0 }, 0).y).toBeCloseTo(0);
    expect(project({ latitude: -MERCATOR_LIMIT, longitude: 0 }, 0).y).toBeCloseTo(256);
  });

  it('agrees with the published OpenStreetMap tile index for London', () => {
    const { x, y } = project({ latitude: 51.5074, longitude: -0.1278 }, 13);
    expect([Math.floor(x / TILE_SIZE), Math.floor(y / TILE_SIZE)]).toEqual([4093, 2724]);
  });
});

describe('clampZoom', () => {
  it('holds zoom inside the supported range', () => {
    expect(clampZoom(MIN_ZOOM - 3)).toBe(MIN_ZOOM);
    expect(clampZoom(MAX_ZOOM + 3)).toBe(MAX_ZOOM);
    expect(clampZoom(DEFAULT_ZOOM)).toBe(DEFAULT_ZOOM);
  });

  it('caps the default below the maximum so coordinates are never over-read', () => {
    expect(DEFAULT_ZOOM).toBeLessThanOrEqual(MAX_ZOOM);
  });
});

describe('tileRange', () => {
  it('covers a viewport wider than the world by repeating the wrapped column', () => {
    const tiles = tileRange({ x: 128, y: 128 }, { height: 256, width: 512 }, 0);
    expect(tiles.map((tile) => tile.left)).toEqual([-128, 128, 384]);
    // Every column resolves to the world's only tile, but each keeps its own key.
    expect(tiles.map((tile) => tile.x)).toEqual([0, 0, 0]);
    expect(tiles.map((tile) => tile.key)).toEqual(['0/-1/0', '0/0/0', '0/1/0']);
  });

  it('drops rows above and below the world rather than requesting missing tiles', () => {
    const tiles = tileRange({ x: 128, y: 128 }, { height: 1024, width: 256 }, 0);
    expect(tiles).toHaveLength(1);
    expect(tiles[0]).toMatchObject({ top: 384, x: 0, y: 0, z: 0 });
  });

  it('positions each tile at its offset from the viewport origin', () => {
    const tiles = tileRange({ x: 256, y: 256 }, { height: 256, width: 256 }, 1);
    expect(tiles).toHaveLength(4);
    expect(tiles.map((tile) => [tile.x, tile.y])).toEqual([
      [0, 0],
      [0, 1],
      [1, 0],
      [1, 1],
    ]);
    expect(tiles.map((tile) => [tile.left, tile.top])).toEqual([
      [-128, -128],
      [-128, 128],
      [128, -128],
      [128, 128],
    ]);
  });

  it('wraps negative columns onto the far side of the world', () => {
    const tiles = tileRange({ x: 0, y: 256 }, { height: 256, width: 256 }, 1);
    expect([...new Set(tiles.map((tile) => tile.x))]).toEqual([1, 0]);
  });
});

describe('tileUrl', () => {
  it('fills the OpenStreetMap template by default', () => {
    expect(tileUrl({ key: '13/4092/2724', left: 0, top: 0, x: 4092, y: 2724, z: 13 })).toBe(
      'https://tile.openstreetmap.org/13/4092/2724.png'
    );
  });

  it('swaps tile hosts by taking a different template', () => {
    expect(
      tileUrl({ key: '3/1/2', left: 0, top: 0, x: 1, y: 2, z: 3 }, 'https://example.test/tiles/{x}/{y}/{z}@2x.webp')
    ).toBe('https://example.test/tiles/1/2/3@2x.webp');
  });
});

describe('OPENSTREETMAP', () => {
  it('carries the attribution its tile policy requires', () => {
    expect(OPENSTREETMAP.attribution).toMatch(/OpenStreetMap/);
    expect(OPENSTREETMAP.href).toMatch(/^https:\/\//);
    expect(OPENSTREETMAP.template).toContain('{z}');
  });
});

describe('clampCenter', () => {
  it('wraps the center around the antimeridian', () => {
    expect(clampCenter({ x: 300, y: 128 }, { height: 64, width: 64 }, 0).x).toBe(44);
    expect(clampCenter({ x: -44, y: 128 }, { height: 64, width: 64 }, 0).x).toBe(212);
  });

  it('keeps the viewport inside the world vertically', () => {
    expect(clampCenter({ x: 128, y: 0 }, { height: 64, width: 64 }, 0).y).toBe(32);
    expect(clampCenter({ x: 128, y: 256 }, { height: 64, width: 64 }, 0).y).toBe(224);
  });

  it('centers the world when the viewport is taller than it', () => {
    expect(clampCenter({ x: 128, y: 10 }, { height: 1024, width: 64 }, 0).y).toBe(128);
  });
});

describe('rescale', () => {
  it('leaves the center alone when the zoom does not change', () => {
    expect(rescale({ x: 1000, y: 1000 }, 10, 10, { x: 50, y: -20 })).toEqual({ x: 1000, y: 1000 });
  });

  it('holds the anchored point still across a zoom step', () => {
    // The world doubles, so the point under the anchor must land back under it.
    expect(rescale({ x: 1000, y: 1000 }, 10, 11, { x: 50, y: -20 })).toEqual({ x: 2050, y: 1980 });
  });

  it('halves the center when zooming out from the middle of the stage', () => {
    expect(rescale({ x: 1000, y: 1000 }, 10, 9, { x: 0, y: 0 })).toEqual({ x: 500, y: 500 });
  });
});

describe('screenOffset', () => {
  const location = { latitude: 44.5, longitude: -72.5 };

  it('puts the location at the middle of the viewport when the map is centered on it', () => {
    const center = project(location, DEFAULT_ZOOM);
    expect(screenOffset(location, center, { height: 192, width: 640 }, DEFAULT_ZOOM)).toEqual({ x: 320, y: 96 });
  });

  it('moves the location opposite the panned center', () => {
    const anchor = project(location, DEFAULT_ZOOM);

    const offset = screenOffset(location, { x: anchor.x + 50, y: anchor.y + 20 }, { height: 192, width: 640 }, DEFAULT_ZOOM);

    expect(offset).toEqual({ x: 270, y: 76 });
  });
});

describe('fitBounds', () => {
  const VIEWPORT = { height: 400, width: 640 };

  it('frames a single location at the maximum zoom', () => {
    const only = { latitude: 37.16, longitude: -80.45 };
    const fit = fitBounds([only], VIEWPORT);
    expect(fit.zoom).toBe(MAX_ZOOM);
    expect(fit.center).toEqual(project(only, MAX_ZOOM));
  });

  it('shows the whole world when there is nothing to frame', () => {
    const fit = fitBounds([], VIEWPORT);
    expect(fit.zoom).toBe(MIN_ZOOM);
    expect(fit.center).toEqual(project({ latitude: 0, longitude: 0 }, MIN_ZOOM));
  });

  it('frames every location inside the viewport', () => {
    const locations = [
      { latitude: 37.16, longitude: -80.45 },
      { latitude: 36.84, longitude: -79.92 },
      { latitude: 37.51, longitude: -80.98 },
    ];
    const { center, zoom } = fitBounds(locations, VIEWPORT);
    for (const location of locations) {
      const offset = screenOffset(location, center, VIEWPORT, zoom);
      expect(offset.x).toBeGreaterThanOrEqual(0);
      expect(offset.x).toBeLessThanOrEqual(VIEWPORT.width);
      expect(offset.y).toBeGreaterThanOrEqual(0);
      expect(offset.y).toBeLessThanOrEqual(VIEWPORT.height);
    }
  });

  it('picks the largest zoom that still frames them', () => {
    const locations = [
      { latitude: 37.16, longitude: -80.45 },
      { latitude: 37.51, longitude: -80.98 },
    ];
    const { zoom } = fitBounds(locations, VIEWPORT);
    const spanAt = (z: number) => {
      const points = locations.map((location) => project(location, z));
      return { x: Math.abs(points[0].x - points[1].x), y: Math.abs(points[0].y - points[1].y) };
    };
    // It fits at the chosen zoom...
    expect(spanAt(zoom).x).toBeLessThanOrEqual(VIEWPORT.width);
    expect(spanAt(zoom).y).toBeLessThanOrEqual(VIEWPORT.height);
    // ...and one step further in would not, which is what "largest" means.
    const tighter = spanAt(zoom + 1);
    expect(tighter.x > VIEWPORT.width || tighter.y > VIEWPORT.height).toBe(true);
  });

  it('respects the privacy ceiling for a span tighter than the cap allows', () => {
    const locations = [
      { latitude: 37.16, longitude: -80.45 },
      { latitude: 37.1601, longitude: -80.4501 },
    ];
    expect(fitBounds(locations, VIEWPORT).zoom).toBe(MAX_ZOOM);
  });

  it('frames an antimeridian-spanning set the long way, at the zoom floor', () => {
    const locations = [
      { latitude: 0, longitude: -179 },
      { latitude: 0, longitude: 179 },
    ];
    const fit = fitBounds(locations, VIEWPORT);
    // 358 degrees of longitude does not fit in 640px even fully zoomed out, so
    // the zoom floor is what frames it, and the center is the midpoint of the
    // longitudes as given -- not the short way across the dateline.
    expect(fit.zoom).toBe(MIN_ZOOM);
    expect(fit.center).toEqual(project({ latitude: 0, longitude: 0 }, MIN_ZOOM));
  });
});
