// The jiggle probe — the only check here that models a click a hand can make.
//
// Playwright's own click() presses and releases at a single point. A human
// hand always moves a pixel or two, and that difference is exactly what hid
// bug #3: panning started on any movement, and a pan rebuilds every marker
// element, so a press that drifted one pixel destroyed the button it started
// on and no click fired at all. A probe that clicked without moving reported
// success while the bug was live.
//
// DRAG_THRESHOLD in site/src/scripts/map-stage.ts is 3, and the jiggle moves
// diagonally, so the distance travelled is dx * sqrt(2): 0/1/2 px stay under
// the threshold and must click, 5 px crosses it and must pan instead. A
// gesture is a click or a drag, never both.
const { busiestMarker, clicksSoFar, openMap, popupHidden, recordClicks, runProbe } = require('./lib/harness');

const CLICK_JIGGLES = [0, 1, 2];
const DRAG_JIGGLE = 5;

async function jiggle(page, marker, dx) {
  const box = await marker.boundingBox();
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;

  // Tag the element so we can tell "the same button survived" from "a
  // re-render replaced it with one that looks identical".
  await marker.evaluate((el) => {
    el.dataset.probeId = 'pressed';
  });

  await page.mouse.move(cx, cy);
  await page.mouse.down();
  if (dx > 0) await page.mouse.move(cx + dx, cy + dx);
  await page.mouse.up();
  await page.waitForTimeout(200);

  return {
    clicks: await clicksSoFar(page),
    survived: await page.evaluate(
      () => !!document.querySelector('[data-marker][data-probe-id="pressed"], [data-marker-leaf][data-probe-id="pressed"]')
    ),
  };
}

runProbe('jiggle', async (page, report) => {
  for (const dx of CLICK_JIGGLES) {
    await openMap(page);
    await recordClicks(page);
    const marker = await busiestMarker(page);
    const { clicks, survived } = await jiggle(page, marker, dx);

    report.check(
      `${dx}px jiggle still clicks the marker`,
      clicks.some((click) => click.inMarker),
      JSON.stringify(clicks)
    );
    report.check(`${dx}px jiggle leaves the marker element alive`, survived);
    report.check(`${dx}px jiggle opens the popup`, (await popupHidden(page)) === false);
  }

  await openMap(page);
  await recordClicks(page);
  const marker = await busiestMarker(page);
  const dragged = await jiggle(page, marker, DRAG_JIGGLE);
  report.check(
    `${DRAG_JIGGLE}px drag does not also click the marker`,
    !dragged.clicks.some((click) => click.inMarker),
    JSON.stringify(dragged.clicks)
  );
});
