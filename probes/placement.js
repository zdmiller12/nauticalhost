// The placement probe — a popup stays inside the stage, from every corner.
//
// The stage is overflow-hidden, so a popup placed past an edge is not
// awkwardly positioned, it is *gone*: no scrollbar, no clipping artefact,
// nothing to tell a visitor that a place card ever opened. The fix flips the
// popup to the near side of its anchor, and the only way to see whether the
// flip actually keeps it on screen is to measure both boxes in a browser that
// has layout. happy-dom reports 0 for every box, which is exactly the input
// placePopup reads as "unconstrained".
const { busiestMarker, openMap, popupHidden, runProbe } = require('./lib/harness');

const INSET = 44;

const stageBox = (page) => page.locator('[data-compendium-map] [data-map-stage]').boundingBox();

// Pan by dragging the stage itself. Clustering depends on zoom, not on pan,
// so membership is unchanged and the same marker simply arrives somewhere
// else; the drag is stepped so it crosses DRAG_THRESHOLD mid-gesture the way
// a hand does.
async function panBy(page, dx, dy) {
  const stage = await stageBox(page);
  const fromX = stage.x + stage.width / 2;
  const fromY = stage.y + stage.height / 2;
  await page.mouse.move(fromX, fromY);
  await page.mouse.down();
  for (let step = 1; step <= 10; step++) {
    await page.mouse.move(fromX + (dx * step) / 10, fromY + (dy * step) / 10);
  }
  await page.mouse.up();
  await page.waitForTimeout(250);
}

const CORNERS = [
  ['top-left', (stage) => ({ x: stage.x + INSET, y: stage.y + INSET })],
  ['top-right', (stage) => ({ x: stage.x + stage.width - INSET, y: stage.y + INSET })],
  ['bottom-left', (stage) => ({ x: stage.x + INSET, y: stage.y + stage.height - INSET })],
  ['bottom-right', (stage) => ({ x: stage.x + stage.width - INSET, y: stage.y + stage.height - INSET })],
];

runProbe('placement', async (page, report) => {
  for (const [name, targetOf] of CORNERS) {
    await openMap(page);
    const stage = await stageBox(page);
    const target = targetOf(stage);

    // The legend is an overlay in the stage's top-left and it swallows
    // pointer events, so a marker underneath it cannot be hovered at all --
    // reachable only by panning it out. Aim just clear of the legend rather
    // than pretending that corner is usable.
    const legend = await page.locator('[data-map-legend]').boundingBox();
    if (target.x < legend.x + legend.width && target.y < legend.y + legend.height) {
      report.note(`${name}: shifted below the legend, which occludes that corner`);
      target.y = legend.y + legend.height + INSET;
    }

    const marker = await busiestMarker(page);
    const box = await marker.boundingBox();
    await panBy(page, target.x - (box.x + box.width / 2), target.y - (box.y + box.height / 2));

    // The pan rebuilt every marker, so re-find it and hover where it landed.
    const moved = await busiestMarker(page);
    await moved.hover();
    await page.waitForTimeout(250);

    if (await popupHidden(page)) {
      report.check(`${name}: the popup opens`, false, 'still hidden after hover');
      continue;
    }

    // Measured in the stage's own layout coordinates rather than viewport
    // ones. A marker panned to the very edge has a box that pokes outside the
    // stage, and hovering it makes Playwright scroll the stage to reveal it —
    // an overflow-hidden element has no scrollbar but is still
    // programmatically scrollable. That scroll shifts every viewport
    // measurement underneath the probe while the popup is placed perfectly.
    const metrics = await page.evaluate(() => {
      const stageEl = document.querySelector('[data-compendium-map] [data-map-stage]');
      const popupEl = document.querySelector('[data-map-popup]');
      const scrolled = { left: stageEl.scrollLeft, top: stageEl.scrollTop };
      // Put it back: a visitor cannot scroll this, so no later check should
      // inherit a scrolled stage.
      stageEl.scrollLeft = 0;
      stageEl.scrollTop = 0;
      return {
        popup: {
          height: popupEl.offsetHeight,
          left: popupEl.offsetLeft,
          top: popupEl.offsetTop,
          width: popupEl.offsetWidth,
        },
        scrolled,
        stage: { height: stageEl.clientHeight, width: stageEl.clientWidth },
      };
    });

    const { popup, stage: stageBoxed } = metrics;
    const inside =
      popup.left >= -1 &&
      popup.top >= -1 &&
      popup.left + popup.width <= stageBoxed.width + 1 &&
      popup.top + popup.height <= stageBoxed.height + 1;
    report.check(
      `${name}: the popup stays inside the stage`,
      inside,
      `popup ${popup.width}x${popup.height} at (${popup.left}, ${popup.top}) in ` +
        `${stageBoxed.width}x${stageBoxed.height}`
    );
    if (metrics.scrolled.left || metrics.scrolled.top) {
      report.note(
        `${name}: the driver scrolled the stage to reach that marker ` +
          `(${metrics.scrolled.left}, ${metrics.scrolled.top}); reset before measuring`
      );
    }
  }
});
