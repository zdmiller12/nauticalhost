import { DEFAULT_ZOOM, project, screenOffset, type LatLon } from '../lib/slippy-map';
import { createMapStage } from './map-stage';

/**
 * Wires up one `[data-photo-map]`: the shared map stage, with a single pin for
 * the photo's own location drawn over it. Returns a teardown for the stage's
 * global listeners.
 *
 * The pin is queried *before* the stage is created: a root without a pin is not
 * a photo map, and creating the stage first would render tiles into markup that
 * can never show the one thing it exists to show.
 */
export function initPhotoMap(root: HTMLElement): () => void {
  const pin = root.querySelector<HTMLElement>('[data-map-pin]');
  if (!pin) return () => {};

  // Already rounded to ~1km by `formatLocation`; this is the only position the
  // page ever publishes.
  const location: LatLon = { latitude: Number(root.dataset.latitude), longitude: Number(root.dataset.longitude) };

  const stage = createMapStage(root, {
    home: () => ({ center: project(location, DEFAULT_ZOOM), zoom: DEFAULT_ZOOM }),
    onRender: (map) => {
      const offset = screenOffset(location, map.center(), map.viewport(), map.zoom());
      pin.style.left = `${offset.x}px`;
      pin.style.top = `${offset.y}px`;
    },
  });
  if (!stage) return () => {};
  return () => stage.destroy();
}

for (const root of document.querySelectorAll<HTMLElement>('[data-photo-map]')) {
  initPhotoMap(root);
}
