import { describe, it, expect } from 'vitest';
import { CLUSTER_RADIUS, clusterPoints } from '../src/lib/map-clusters';
import { MAX_ZOOM, project } from '../src/lib/slippy-map';

const at = (latitude: number, longitude: number, slug: string) => ({ latitude, longitude, slug });

describe('clusterPoints', () => {
  it('returns nothing for no points', () => {
    expect(clusterPoints([], 13)).toEqual([]);
  });

  it('leaves distant points as single-member clusters', () => {
    const clusters = clusterPoints([at(37.16, -80.45, 'a'), at(40.71, -74.0, 'b')], 13);
    expect(clusters).toHaveLength(2);
    expect(clusters.map((cluster) => cluster.slugs)).toEqual([['a'], ['b']]);
  });

  it('groups points inside the cluster radius', () => {
    // 0.01 degrees of longitude is well under 44px at zoom 10.
    const clusters = clusterPoints([at(37.16, -80.45, 'a'), at(37.16, -80.44, 'b')], 10);
    expect(clusters).toHaveLength(1);
    expect(clusters[0].slugs).toEqual(['a', 'b']);
  });

  it('separates those same points once the zoom spreads them past the radius', () => {
    const clusters = clusterPoints([at(37.16, -80.45, 'a'), at(37.16, -80.44, 'b')], MAX_ZOOM);
    expect(clusters).toHaveLength(2);
  });

  it('puts a cluster centroid at the mean of its members', () => {
    const points = [at(37.16, -80.45, 'a'), at(37.16, -80.44, 'b')];
    const [cluster] = clusterPoints(points, 10);
    const projected = points.map((point) => project(point, 10));
    expect(cluster.center.x).toBeCloseTo((projected[0].x + projected[1].x) / 2, 6);
    expect(cluster.center.y).toBeCloseTo((projected[0].y + projected[1].y) / 2, 6);
  });

  it('marks a cluster of distinct coordinates splittable below the zoom ceiling', () => {
    const [cluster] = clusterPoints([at(37.16, -80.45, 'a'), at(37.16, -80.44, 'b')], 10);
    expect(cluster.splittable).toBe(true);
  });

  it('marks a cluster of identical coordinates unsplittable at any zoom', () => {
    const identical = [at(37.16, -80.45, 'a'), at(37.16, -80.45, 'b'), at(37.16, -80.45, 'c')];
    expect(clusterPoints(identical, 10)[0].splittable).toBe(false);
    expect(clusterPoints(identical, MAX_ZOOM)[0].splittable).toBe(false);
  });

  it('marks every cluster unsplittable at the zoom ceiling', () => {
    // Close enough to still cluster at MAX_ZOOM, but not identical: zooming
    // further is what would separate them, and there is no further to go.
    const clusters = clusterPoints([at(37.16, -80.45, 'a'), at(37.1601, -80.4501, 'b')], MAX_ZOOM);
    expect(clusters).toHaveLength(1);
    expect(clusters[0].splittable).toBe(false);
  });

  it('keeps a single point unsplittable', () => {
    expect(clusterPoints([at(37.16, -80.45, 'a')], 10)[0].splittable).toBe(false);
  });

  it('exposes the grouping radius it used', () => {
    expect(CLUSTER_RADIUS).toBe(44);
  });

  it('carries the zoom its center was projected at onto every cluster', () => {
    const clusters = clusterPoints([at(37.16, -80.45, 'a'), at(40.71, -74.0, 'b')], 11);
    expect(clusters.map((cluster) => cluster.zoom)).toEqual([11, 11]);
  });
});
