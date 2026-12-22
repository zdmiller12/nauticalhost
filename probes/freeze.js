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
  const CAP = 4;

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

  // The mini-grid is capped, because the stage clips what it cannot fit and
  // says nothing about it. The count line has to own up to the subset.
  const shown = await page.evaluate(() => document.querySelectorAll('[data-popup-grid] > li').length);
  report.check('the mini-grid holds at most a popup-full', shown <= CAP, `${shown} cards`);
  const countText = await page.evaluate(() => document.querySelector('[data-popup-count]').textContent);
  report.check(
    'the count line admits how many are not shown',
    members > CAP ? countText === `Showing ${CAP} of ${members} photos here` : countText === `${members} photos here`,
    countText
  );
  const popupHeight = (await page.locator('[data-map-popup]').boundingBox()).height;
  const stageHeight = (await page.locator('[data-compendium-map] [data-map-stage]').boundingBox()).height;
  report.check(
    'the popup is shorter than the stage that clips it',
    popupHeight <= stageHeight,
    `${Math.round(popupHeight)}px in ${Math.round(stageHeight)}px`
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
  // Checked before the pointer moves, because only close() clears this: a
  // pointer leaving a frozen popup is specifically the thing that does not.
  report.check(
    'the close button unfreezes it',
    await page.evaluate(() => !document.querySelector('[data-map-popup]').hasAttribute('data-frozen'))
  );

  // Then step off the map. Clicking the x leaves the pointer wherever the x
  // was, which on a busy map can be over another marker -- and that marker
  // hover-opening its own place card is correct behavior, not a leak. Asking
  // "is anything open" while the pointer is still on the map asks the wrong
  // question.
  await page.mouse.move(5, 5);
  await page.waitForTimeout(250);
  report.check('the popup is closed once the pointer is off the map', (await popupHidden(page)) === true);

  // The cards the popup borrowed must be back in the grid — the invariant the
  // happy-dom suite tests, re-checked here against a real render.
  const popupCards = await page.evaluate(() => document.querySelectorAll('[data-popup-grid] > li').length);
  report.check('the popup gave its borrowed cards back', popupCards === 0, `${popupCards} left behind`);
});
