// The style probe — computed presentation, which is the other thing happy-dom
// does not have: it parses no stylesheet, so every getComputedStyle question
// below is unanswerable in the unit suite.
//
// What it pins: a marker advertises itself as clickable, the stage advertises
// itself as draggable, and a frozen popup is visibly different from one a
// hover opened (the visual half of the state that also turns pointer events
// back on).
const { busiestMarker, openMap, runProbe } = require('./lib/harness');

const popupPresentation = (page) =>
  page.evaluate(() => {
    const popup = document.querySelector('[data-map-popup]');
    const style = getComputedStyle(popup);
    return {
      border: style.borderTopColor,
      frozen: popup.hasAttribute('data-frozen'),
      pointerEvents: style.pointerEvents,
      shadow: style.boxShadow,
    };
  });

runProbe('style', async (page, report) => {
  await openMap(page);
  const marker = await busiestMarker(page);

  report.check(
    'the marker shows a pointer cursor',
    (await marker.evaluate((el) => getComputedStyle(el).cursor)) === 'pointer'
  );
  const stageCursor = await page.evaluate(
    () => getComputedStyle(document.querySelector('[data-compendium-map] [data-map-stage]')).cursor
  );
  report.check('the stage shows a grab cursor', stageCursor.startsWith('grab'), stageCursor);

  await marker.hover();
  await page.waitForTimeout(250);
  const hovering = await popupPresentation(page);
  report.check('a hovered popup is not frozen', hovering.frozen === false);
  report.check(
    'a hovered popup lets the pointer through to the map',
    hovering.pointerEvents === 'none',
    hovering.pointerEvents
  );

  await marker.click();
  await page.waitForTimeout(350);
  const frozen = await popupPresentation(page);
  report.check('a frozen popup is marked frozen', frozen.frozen === true);
  report.check('a frozen popup is interactive', frozen.pointerEvents === 'auto', frozen.pointerEvents);
  report.check(
    'freezing changes how the popup looks',
    frozen.border !== hovering.border || frozen.shadow !== hovering.shadow,
    `border ${hovering.border} -> ${frozen.border}`
  );
});
