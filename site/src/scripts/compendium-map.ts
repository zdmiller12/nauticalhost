// Draws the Compendium map's markers, clusters, spiderfy and legend. Pure
// rendering over the pan/zoom engine (`./map-stage`): this module owns
// `[data-map-markers]` and `[data-map-legend]`, nothing else.

import { CLUSTER_RADIUS, clusterPoints, type Cluster } from '../lib/map-clusters';
import { colorForDate, colorsBySlug, legendFor } from '../lib/map-legend';
import type { BrowsePhoto } from '../lib/photo-browse';
import { sortPhotos, type SortKey } from '../lib/photo-sort';
import { fitBounds, rescale } from '../lib/slippy-map';
import type { Point } from '../lib/zoom';
import { createMapStage, type MapStage } from './map-stage';

/** How far a fanned leaf sits from its anchor, in stage pixels. */
const FAN_RADIUS = CLUSTER_RADIUS * 1.6;

/** Stage pixels: a single-member pin's diameter. */
const PIN_SIZE = 28;

/** Stage pixels: a fanned leaf's diameter, matching a single pin. */
const LEAF_SIZE = 24;

// `cursor-pointer` is explicit, not inherited: the stage under these markers
// sets `cursor-grab`, and a button's own default cursor is an arrow, so
// without this a count pin looks like part of the draggable surface.
const MARKER_STYLE =
  'absolute flex -translate-x-1/2 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border-2 border-white text-[10px] font-semibold text-white shadow-md';

export interface MarkerSelection {
  /** Stage pixels, so the popup can place itself beside the marker. */
  anchor: Point;
  cluster: Cluster;
}

export interface CompendiumMapOptions {
  /** A marker gained or lost the pointer; `null` on leave. */
  onHover: (selection: MarkerSelection | null) => void;
  /** Fires at the end of every actual stage render (pan, zoom, fan, update). */
  onRedraw: () => void;
  /** A marker was clicked, or `null` when a click landed on the map itself. */
  onSelect: (selection: MarkerSelection | null) => void;
}

export interface CompendiumMapController {
  destroy(): void;
  /** Zooms toward a splittable cluster, or fans an unsplittable one. */
  open(cluster: Cluster): void;
  update(photos: BrowsePhoto[], sortKey: SortKey): void;
}

type LocatedPhoto = BrowsePhoto & { latitude: number; longitude: number };

const isLocated = (photo: BrowsePhoto): photo is LocatedPhoto =>
  photo.latitude !== null && photo.longitude !== null;

/** Equal, order-independent: a cluster's own slug order need not match `fanned`'s. */
const sameMembers = (a: string[], b: string[]): boolean =>
  a.length === b.length && new Set(a).size === new Set([...a, ...b]).size;

/**
 * Wires one map root to draw markers and a legend over the stage. Returns
 * `null` when the root lacks the stage or either element this module draws
 * into, matching `createMapStage`'s own contract for a missing dependency.
 */
export function initCompendiumMap(root: HTMLElement, options: CompendiumMapOptions): CompendiumMapController | null {
  const markersEl = root.querySelector<HTMLElement>('[data-map-markers]');
  const legendEl = root.querySelector<HTMLElement>('[data-map-legend]');
  const stageEl = root.querySelector<HTMLElement>('[data-map-stage]');
  const tiersEl = legendEl?.querySelector<HTMLElement>('[data-legend-tiers]');
  const datesEl = legendEl?.querySelector<HTMLElement>('[data-legend-dates]');
  const gradientEl = legendEl?.querySelector<HTMLElement>('[data-legend-gradient]');
  const rugEl = legendEl?.querySelector<HTMLElement>('[data-legend-rug]');
  const fromEl = legendEl?.querySelector<HTMLElement>('[data-legend-from]');
  const toEl = legendEl?.querySelector<HTMLElement>('[data-legend-to]');
  if (!stageEl || !markersEl || !legendEl || !tiersEl || !datesEl || !gradientEl || !rugEl || !fromEl || !toEl) {
    return null;
  }

  const listeners = new AbortController();
  const { signal } = listeners;

  let located: LocatedPhoto[] = [];
  let sortKey: SortKey = 'date';
  let colors: Map<string, string> = new Map();
  let fanned: string[] | null = null;

  const viewportOf = (): { height: number; width: number } => ({
    height: stageEl.clientHeight,
    width: stageEl.clientWidth,
  });

  const wedgeGradient = (slugs: string[]): string => {
    const members = sortPhotos(
      located.filter((photo) => slugs.includes(photo.slug)),
      sortKey
    );
    const step = 100 / members.length;
    const stops = members.map((member, index) => {
      const color = colors.get(member.slug)!;
      return `${color} ${(index * step).toFixed(3)}% ${((index + 1) * step).toFixed(3)}%`;
    });
    return `conic-gradient(${stops.join(', ')})`;
  };

  const clearChildren = (el: HTMLElement): void => {
    el.innerHTML = '';
  };

  const emitSelection = (anchor: Point, cluster: Cluster, event: Event): void => {
    event.stopPropagation();
    options.onSelect({ anchor, cluster });
  };

  const emitHoverEnter = (anchor: Point, cluster: Cluster): void => options.onHover({ anchor, cluster });
  const emitHoverLeave = (): void => options.onHover(null);

  const appendMarker = (mapStage: MapStage, cluster: Cluster): void => {
    const anchor = mapStage.toStage(cluster.center);
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.marker = '';
    button.dataset.markerSlugs = cluster.slugs.join(',');
    button.className = MARKER_STYLE;
    button.style.left = `${anchor.x}px`;
    button.style.top = `${anchor.y}px`;

    if (cluster.slugs.length === 1) {
      const size = PIN_SIZE;
      button.style.width = `${size}px`;
      button.style.height = `${size}px`;
      button.style.background = colors.get(cluster.slugs[0])!;
    } else {
      const size = PIN_SIZE + Math.min(24, cluster.slugs.length * 2);
      button.style.width = `${size}px`;
      button.style.height = `${size}px`;
      button.style.background = wedgeGradient(cluster.slugs);
      button.textContent = String(cluster.slugs.length);
    }

    button.addEventListener('click', (event) => emitSelection(anchor, cluster, event), { signal });
    button.addEventListener('pointerenter', () => emitHoverEnter(anchor, cluster), { signal });
    button.addEventListener('pointerleave', emitHoverLeave, { signal });
    markersEl.append(button);
  };

  const appendFan = (mapStage: MapStage, cluster: Cluster): void => {
    const anchor = mapStage.toStage(cluster.center);
    const count = cluster.slugs.length;
    const svgNs = 'http://www.w3.org/2000/svg';
    const leaders = document.createElementNS(svgNs, 'svg');
    leaders.setAttribute('class', 'pointer-events-none absolute left-0 top-0 h-full w-full overflow-visible');
    markersEl.append(leaders);

    cluster.slugs.forEach((slug, index) => {
      const angle = (2 * Math.PI * index) / count - Math.PI / 2;
      const leafX = anchor.x + FAN_RADIUS * Math.cos(angle);
      const leafY = anchor.y + FAN_RADIUS * Math.sin(angle);

      const line = document.createElementNS(svgNs, 'line');
      line.setAttribute('x1', String(anchor.x));
      line.setAttribute('y1', String(anchor.y));
      line.setAttribute('x2', String(leafX));
      line.setAttribute('y2', String(leafY));
      line.setAttribute('stroke', 'white');
      line.setAttribute('stroke-width', '2');
      leaders.append(line);

      const leaf = document.createElement('button');
      leaf.type = 'button';
      leaf.dataset.markerLeaf = '';
      leaf.className = MARKER_STYLE;
      leaf.style.left = `${leafX}px`;
      leaf.style.top = `${leafY}px`;
      leaf.style.width = `${LEAF_SIZE}px`;
      leaf.style.height = `${LEAF_SIZE}px`;
      leaf.style.background = colors.get(slug)!;
      const leafCluster: Cluster = { center: cluster.center, slugs: [slug], splittable: false, zoom: cluster.zoom };
      const leafAnchor = { x: leafX, y: leafY };
      leaf.addEventListener('click', (event) => emitSelection(leafAnchor, leafCluster, event), { signal });
      leaf.addEventListener('pointerenter', () => emitHoverEnter(leafAnchor, leafCluster), { signal });
      leaf.addEventListener('pointerleave', emitHoverLeave, { signal });
      markersEl.append(leaf);
    });
  };

  const draw = (mapStage: MapStage): void => {
    clearChildren(markersEl);
    const clusters = clusterPoints(located, mapStage.zoom());
    for (const cluster of clusters) {
      if (fanned && sameMembers(fanned, cluster.slugs)) {
        appendFan(mapStage, cluster);
      } else {
        appendMarker(mapStage, cluster);
      }
    }
    options.onRedraw();
  };

  const stage: MapStage | null = createMapStage(root, {
    home: () => fitBounds(located, viewportOf()),
    onRender: (mapStage) => draw(mapStage),
  });
  if (!stage) return null;

  const drawLegend = (): void => {
    legendEl.hidden = located.length === 0;
    if (located.length === 0) return;

    const legend = legendFor(located, sortKey);
    if (legend.kind === 'tier') {
      datesEl.hidden = true;
      clearChildren(tiersEl);
      for (const bucket of legend.buckets) {
        const item = document.createElement('li');
        item.className = 'flex items-center gap-1.5';
        const swatch = document.createElement('span');
        swatch.className = 'inline-block h-2.5 w-2.5 rounded-full';
        swatch.style.background = bucket.color;
        const label = document.createElement('span');
        label.textContent = bucket.label;
        item.append(swatch, label);
        tiersEl.append(item);
      }
      return;
    }

    datesEl.hidden = false;
    gradientEl.style.background = `linear-gradient(to right, ${colorForDate(0)}, ${colorForDate(0.5)}, ${colorForDate(1)})`;
    clearChildren(rugEl);
    for (const mark of legend.marks) {
      const tick = document.createElement('span');
      tick.className = 'absolute top-0 h-full w-px bg-ink/60';
      tick.style.left = `${mark * 100}%`;
      rugEl.append(tick);
    }
    fromEl.textContent = legend.from;
    toEl.textContent = legend.to;
  };

  stageEl.addEventListener(
    'click',
    (event) => {
      const target = event.target as HTMLElement;
      if (target.closest('[data-marker], [data-marker-leaf], [data-map-popup]')) return;
      options.onSelect(null);
    },
    { signal }
  );

  return {
    destroy: () => {
      listeners.abort();
      stage.destroy();
    },
    open: (cluster) => {
      if (cluster.splittable) {
        fanned = null;
        const nextZoom = cluster.zoom + 1;
        // cluster.center is world pixels at cluster.zoom, not necessarily the
        // map's current zoom: a cluster captured by a hover or click can be
        // held (by the popup) across a pan, zoom, or filter change before
        // `open` is ever called. Rescale from the zoom it was actually
        // projected at, or the map zooms in on a different part of the planet.
        stage.moveTo(rescale(cluster.center, cluster.zoom, nextZoom, { x: 0, y: 0 }), nextZoom);
      } else {
        fanned = [...cluster.slugs];
        stage.render();
      }
    },
    update: (photos, key) => {
      located = photos.filter(isLocated);
      sortKey = key;
      fanned = null;
      colors = colorsBySlug(located, sortKey);
      const fit = fitBounds(located, stage.viewport());
      stage.moveTo(fit.center, fit.zoom);
      drawLegend();
    },
  };
}
