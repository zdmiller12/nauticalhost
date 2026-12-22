// The pan probe — dragging moves the map, on both consumers of the shared
// stage.
//
// This is the other half of the click-or-drag question: bug #2 was fixed by
// calling setPointerCapture only once a drag has begun, and the way to be sure
// that fix did not simply break panning is to drag both maps for real. The
// photo mini-map shares site/src/scripts/map-stage.ts, so a regression there
// shows up on a page nobody was looking at.
const { BASE_URL, openMap, runProbe } = require('./lib/harness');

const COMPENDIUM_DRAG = 180;
const MINI_MAP_DRAG = 120;

// Several small steps, like a real drag, so the threshold is crossed
// mid-gesture rather than in one teleporting jump.
async function dragStage(page, selector, dx) {
  const box = await page.locator(selector).first().boundingBox();
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  for (let step = 1; step <= 10; step++) await page.mouse.move(cx + (dx * step) / 10, cy);
  await page.mouse.up();
  await page.waitForTimeout(300);
}

const leftOf = (page, selector) =>
  page.evaluate((sel) => {
    const el = document.querySelector(sel);
    return el ? Number.parseFloat(el.style.left) : null;
  }, selector);

runProbe('pan', async (page, report) => {
  await openMap(page);
  const before = await leftOf(page, '[data-marker]');
  await dragStage(page, '[data-compendium-map] [data-map-stage]', COMPENDIUM_DRAG);
  const after = await leftOf(page, '[data-marker]');
  report.check(
    'dragging the Compendium map pans it',
    before !== null && after !== null && Math.abs(after - before) > COMPENDIUM_DRAG / 2,
    `marker left ${before} -> ${after}`
  );

  // The mini-map lives on a photo page, and only a located photo has one.
  await page.goto(`${BASE_URL}/compendium`, { waitUntil: 'load' });
  const href = await page.locator('#photo-grid a[data-photo-link]').first().getAttribute('href');
  await page.goto(BASE_URL + href, { waitUntil: 'load' });

  if ((await page.locator('[data-photo-map]').count()) === 0) {
    report.skip('dragging the photo mini-map pans it', `${href} has no location`);
    return;
  }

  await page.waitForSelector('[data-photo-map] [data-map-tiles] img', { timeout: 20000 });
  const pinBefore = await leftOf(page, '[data-map-pin]');
  await dragStage(page, '[data-photo-map] [data-map-stage]', MINI_MAP_DRAG);
  const pinAfter = await leftOf(page, '[data-map-pin]');
  report.check(
    'dragging the photo mini-map pans it',
    pinBefore !== null && pinAfter !== null && Math.abs(pinAfter - pinBefore) > MINI_MAP_DRAG / 2,
    `pin left ${pinBefore} -> ${pinAfter}`
  );
});
