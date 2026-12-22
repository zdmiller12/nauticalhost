// Shared plumbing for the probes: finding a browser, reaching the dev server,
// and reporting pass/fail honestly.
//
// Exit codes are deliberately distinct, because "I could not run" and "the
// thing I measured is broken" are different answers and a caller (or a future
// agent) should not have to read prose to tell them apart:
//
//   0 — every check passed
//   1 — a check failed, or the page threw
//   2 — the probe could not run at all (no browser module, no dev server)
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

const BASE_URL = process.env.PROBE_BASE_URL || 'http://localhost:4321';

// Resolution order, cheapest-to-set-up last: an explicit override, this
// package's own node_modules, then any playwright already sitting in the npx
// cache. The last one is why a machine that has ever run `npx playwright`
// needs no install at all.
function playwrightCandidates() {
  const candidates = [];
  if (process.env.PROBE_PLAYWRIGHT) candidates.push(process.env.PROBE_PLAYWRIGHT);
  candidates.push(path.join(__dirname, '..', 'node_modules', 'playwright'));
  const npxCache = path.join(os.homedir(), '.npm', '_npx');
  try {
    for (const entry of fs.readdirSync(npxCache)) {
      candidates.push(path.join(npxCache, entry, 'node_modules', 'playwright'));
    }
  } catch {
    // No npx cache on this machine; the candidates above still stand.
  }
  return candidates;
}

function loadChromium() {
  for (const candidate of playwrightCandidates()) {
    try {
      return require(candidate).chromium;
    } catch {
      continue;
    }
  }
  console.error(
    [
      'No usable playwright module found.',
      '',
      'Fix with either:',
      '  cd probes && npm install          # installs playwright + chromium here',
      '  PROBE_PLAYWRIGHT=/path/to/playwright npm run probe',
      '',
      'A browser binary is also needed (npx playwright install chromium).',
    ].join('\n')
  );
  process.exit(2);
}

async function requireDevServer() {
  try {
    const response = await fetch(BASE_URL, { signal: AbortSignal.timeout(5000) });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
  } catch (error) {
    console.error(
      [
        `No dev server answering at ${BASE_URL} (${error.message}).`,
        '',
        'Start one, then re-run:',
        '  cd site && npm run dev',
        '',
        'Point elsewhere with PROBE_BASE_URL=http://localhost:4322',
      ].join('\n')
    );
    process.exit(2);
  }
}

// A probe that only prints observations is how the pointer bugs survived
// three rounds of "verified": the output said 'clicks=["BUTTON"]' and a human
// read it as a pass. So a check states what it expected and fails the process
// when it does not get it.
function createReport(name) {
  const results = [];
  return {
    check(label, ok, detail) {
      results.push({ label, ok });
      console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${label}${detail === undefined ? '' : ` — ${detail}`}`);
    },
    note(detail) {
      console.log(`  ....  ${detail}`);
    },
    skip(label, why) {
      results.push({ label, ok: true, skipped: true });
      console.log(`  SKIP  ${label} — ${why}`);
    },
    finish() {
      const failed = results.filter((result) => !result.ok);
      const skipped = results.filter((result) => result.skipped);
      console.log(
        `${name}: ${results.length - failed.length - skipped.length} passed, ` +
          `${failed.length} failed${skipped.length ? `, ${skipped.length} skipped` : ''}`
      );
      if (failed.length) process.exitCode = 1;
      return failed.length === 0;
    },
  };
}

// Every probe wants the same lifecycle, and wants a thrown error to be a
// failure rather than an unhandled rejection that exits 0.
async function runProbe(name, body) {
  console.log(`\n=== ${name} (${BASE_URL}) ===`);
  const chromium = loadChromium();
  await requireDevServer();
  const report = createReport(name);
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { height: 900, width: 1280 } });
    await body(page, report);
  } catch (error) {
    report.check(`${name} ran to completion`, false, error.message);
  } finally {
    await browser.close();
    report.finish();
  }
}

// The Compendium map, already in Map view, with its markers drawn.
async function openMap(page) {
  await page.goto(`${BASE_URL}/compendium?view=map`, { waitUntil: 'load' });
  await page.waitForSelector('[data-marker]', { timeout: 20000 });
}

// The marker holding the most photos: a count bubble is what a visitor aims
// at, and it is the marker all three original bugs were reported against.
function busiestMarker(page) {
  return page.evaluateHandle(() => {
    const members = (marker) => (marker.dataset.markerSlugs || '').split(',').length;
    return [...document.querySelectorAll('[data-marker]')].sort((a, b) => members(b) - members(a))[0];
  });
}

// Record every click with enough identity to tell "the marker got it" from
// "an ancestor got it", which is the shape bug #2 (pointer capture) took.
async function recordClicks(page) {
  await page.evaluate(() => {
    window.__probeClicks = [];
    document.addEventListener(
      'click',
      (event) => {
        const target = event.target;
        window.__probeClicks.push({
          inMarker: !!(target.closest && target.closest('[data-marker], [data-marker-leaf]')),
          isStage: target.dataset ? target.dataset.mapStage !== undefined : false,
          tag: target.tagName,
        });
      },
      true
    );
  });
}

const clicksSoFar = (page) => page.evaluate(() => window.__probeClicks);
const popupHidden = (page) => page.evaluate(() => document.querySelector('[data-map-popup]').hidden);

module.exports = {
  BASE_URL,
  busiestMarker,
  clicksSoFar,
  openMap,
  popupHidden,
  recordClicks,
  runProbe,
};
