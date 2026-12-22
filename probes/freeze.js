// The freeze probe — hover opens the place card, a click pins it, and the
// pointer leaving does not take it away.
//
// It also carries the sharpest check of bug #1: the popup was placed with its
// top-left on the marker's centre and painted above it, so the pointer landed
// on the popup instead of the marker it had just opened, and the two
// oscillated. elementFromPoint at the marker's own centre is the direct
// question that bug was the wrong answer to — happy-dom implements no layout
// and no hit-testing, so it cannot be asked there at all.
const { busiestMarker, clicksSoFar, openMap, popupHidden, recordClicks, runProbe } = require('./lib/harness');

runProbe('freeze', async (page, report) => {
  await openMap(page);
  await recordClicks(page);
  const marker = await busiestMarker(page);
  const members = await marker.evaluate((el) => (el.dataset.markerSlugs || '').split(',').length);
  report.note(`target marker holds ${members} photo(s)`);

  report.check('popup starts closed', (await popupHidden(page)) === true);

  await marker.hover();
  await page.waitForTimeout(250);
  report.check('hover opens the popup', (await popupHidden(page)) === false);

  const box = await marker.boundingBox();
  const atCentre = await page.evaluate(
    ([x, y]) => {
      const el = document.elementFromPoint(x, y);
      return {
        inMarker: !!(el && el.closest && el.closest('[data-marker], [data-marker-leaf]')),
        tag: el ? el.tagName : null,
      };
    },
    [box.x + box.width / 2, box.y + box.height / 2]
  );
  report.check(
    'the pointer still reaches the marker under an open popup',
    atCentre.inMarker,
    `elementFromPoint -> ${atCentre.tag}`
  );

  // Geometry, asked separately and on purpose: the check above passes even
  // with the popup sitting on top of the marker, because an unfrozen popup is
  // pointer-events:none and elementFromPoint skips it. Bug #1 had two halves
  // -- placement and pointer transparency -- and only this half notices if
  // POPUP_OFFSET stops clearing the marker.
  const popupBox = await page.locator('[data-map-popup]').boundingBox();
  const centre = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const covers =
    centre.x >= popupBox.x &&
    centre.x <= popupBox.x + popupBox.width &&
    centre.y >= popupBox.y &&
    centre.y <= popupBox.y + popupBox.height;
  report.check(
    'the open popup is placed clear of its own marker',
    !covers,
    `marker centre (${Math.round(centre.x)}, ${Math.round(centre.y)}) vs popup ` +
      `(${Math.round(popupBox.x)}, ${Math.round(popupBox.y)}) ${Math.round(popupBox.width)}x${Math.round(popupBox.height)}`
  );

  await marker.click();
  await page.waitForTimeout(350);
  report.check('the click reaches the marker, not an ancestor', (await clicksSoFar(page)).some((click) => click.inMarker));
  report.check('the click leaves the popup open', (await popupHidden(page)) === false);
  report.check(
    'the frozen popup is marked frozen',
    await page.evaluate(() => document.querySelector('[data-map-popup]').hasAttribute('data-frozen'))
  );

  // The whole point of freezing: the card survives the pointer going away.
  await page.mouse.move(60, 60);
  await page.waitForTimeout(350);
  report.check('the popup survives the pointer leaving', (await popupHidden(page)) === false);

  await page.click('[data-popup-action="close"]');
  await page.waitForTimeout(250);
  report.check('the close button closes it', (await popupHidden(page)) === true);
  report.check(
    'closing clears the frozen mark',
    await page.evaluate(() => !document.querySelector('[data-map-popup]').hasAttribute('data-frozen'))
  );

  // The cards the popup borrowed must be back in the grid — the invariant the
  // happy-dom suite tests, re-checked here against a real render.
  const popupCards = await page.evaluate(() => document.querySelectorAll('[data-popup-grid] > li').length);
  report.check('the popup gave its borrowed cards back', popupCards === 0, `${popupCards} left behind`);
});
