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

    // The top-left target lands under the legend on purpose. The legend is
    // pointer-events-none, so a pin panned beneath it stays hoverable; if
    // that ever regresses, this corner is the check that notices.
    const legend = await page.locator('[data-map-legend]').boundingBox();
    if (target.x < legend.x + legend.width && target.y < legend.y + legend.height) {
      report.note(`${name}: this marker lands underneath the legend`);
      report.check(
        `${name}: the legend does not swallow pointer events`,
        (await page.evaluate(() => getComputedStyle(document.querySelector('[data-map-legend]')).pointerEvents)) ===
          'none'
      );
    }

    // The zoom and expand buttons sit in the opposite corner and, unlike the
    // legend, have to keep taking pointer events — so a marker panned under
    // them really is unreachable until you pan it out, the way it is on any
    // map with overlay controls. Aim clear of them rather than asserting a
    // corner that cannot work.
    const controls = await page.evaluate(() => {
      const boxes = [...document.querySelectorAll('[data-compendium-map] [data-map-action]')].map((el) =>
        el.getBoundingClientRect()
      );
      return {
        transparentWrapper:
          getComputedStyle(document.querySelector('[data-map-action="expand"]').parentElement).pointerEvents === 'none',
        x: Math.min(...boxes.map((box) => box.left)),
        y: Math.min(...boxes.map((box) => box.top)),
      };
    });
    if (target.x > controls.x - INSET && target.y > controls.y - INSET) {
      report.note(`${name}: shifted clear of the zoom controls, which must stay clickable`);
      report.check(
        `${name}: the controls' wrapper does not swallow pointer events`,
        controls.transparentWrapper,
        'only the buttons themselves should take the pointer'
      );
      target.x = controls.x - INSET;
    }

    const marker = await busiestMarker(page);
    const box = await marker.boundingBox();
    await panBy(page, target.x - (box.x + box.width / 2), target.y - (box.y + box.height / 2));

    // The pan rebuilt every marker, so re-find it and hover where it landed.
    // Moved with the raw mouse rather than locator.hover(): hover() first
    // tries to scroll the element into view, and the stage now undoes any
    // scroll of itself, so the two would fight. A raw move is also what a
    // hand does.
    const moved = await busiestMarker(page);
    const movedBox = await moved.boundingBox();
    await page.mouse.move(movedBox.x + movedBox.width / 2, movedBox.y + movedBox.height / 2);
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

  // The map pans; it never scrolls. Checked after the loop above, because the
  // stage only has anything to scroll once markers have been panned outside
  // its box — before that, setting scrollTop is a no-op and would pass for
  // the wrong reason.
  const scrolled = await page.evaluate(async () => {
    const stageEl = document.querySelector('[data-compendium-map] [data-map-stage]');
    stageEl.scrollTop = 120;
    stageEl.scrollLeft = 80;
    const asked = { left: stageEl.scrollLeft, top: stageEl.scrollTop };
    await new Promise((resolve) => setTimeout(resolve, 100));
    return { asked, settled: { left: stageEl.scrollLeft, top: stageEl.scrollTop } };
  });
  report.check(
    'the stage refuses to stay scrolled',
    scrolled.settled.left === 0 && scrolled.settled.top === 0,
    `asked ${JSON.stringify(scrolled.asked)} -> settled ${JSON.stringify(scrolled.settled)}`
  );
});
