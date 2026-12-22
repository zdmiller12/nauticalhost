// Groups nearby photo locations into map markers. Pure point math over world
// pixels, in the style of `slippy-map.ts`; `compendium-map.ts` owns the wiring.

import { MAX_ZOOM, project } from './slippy-map';
import type { Point } from './zoom';

/**
 * Stage pixels. Roughly a marker's own width, so two markers cluster exactly
 * when they would otherwise overlap.
 */
export const CLUSTER_RADIUS = 44;

export interface ClusterPoint {
  latitude: number;
  longitude: number;
  slug: string;
}

export interface Cluster {
  /** World pixels: the mean of the members' projected positions. */
  center: Point;
  slugs: string[];
  /** Whether zooming toward `center` can still break this cluster apart. */
  splittable: boolean;
  /**
   * The zoom its `center` was projected at — `center` is meaningless without
   * it. World pixels are zoom-dependent, so a consumer that holds a `Cluster`
   * across a zoom change (the map popup does, for its whole open lifetime)
   * must rescale `center` from this zoom, never from whatever zoom the map
   * happens to be at when it finally acts on it.
   */
  zoom: number;
}

/**
 * One marker per group of points within `CLUSTER_RADIUS` at `zoom`, in the
 * order the points arrive, so the output is stable for a stable input.
 *
 * A cluster is `splittable` when its members hold at least two distinct
 * coordinates *and* the zoom is below the ceiling — the two conditions under
 * which "zoom in to separate" is a promise that can be kept. Published
 * coordinates are rounded to ~1km, which at zoom 14 is ~146px, so genuinely
 * distinct places always do eventually separate. Everything else spiderfies
 * instead; see the spec's §"Pins, clusters and spiderfy".
 */
export function clusterPoints(points: ClusterPoint[], zoom: number): Cluster[] {
  const groups: { coordinates: Set<string>; slugs: string[]; sum: Point }[] = [];

  for (const point of points) {
    const projected = project(point, zoom);
    const group = groups.find((candidate) => {
      const count = candidate.slugs.length;
      const x = candidate.sum.x / count;
      const y = candidate.sum.y / count;
      return Math.hypot(x - projected.x, y - projected.y) <= CLUSTER_RADIUS;
    });
    if (group) {
      group.coordinates.add(`${point.latitude},${point.longitude}`);
      group.slugs.push(point.slug);
      group.sum = { x: group.sum.x + projected.x, y: group.sum.y + projected.y };
    } else {
      groups.push({
        coordinates: new Set([`${point.latitude},${point.longitude}`]),
        slugs: [point.slug],
        sum: projected,
      });
    }
  }

  return groups.map((group) => ({
    center: { x: group.sum.x / group.slugs.length, y: group.sum.y / group.slugs.length },
    slugs: group.slugs,
    splittable: group.coordinates.size >= 2 && zoom < MAX_ZOOM,
    zoom,
  }));
}
