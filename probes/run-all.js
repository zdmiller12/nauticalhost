// Runs every probe in one process group and reports which ones failed.
// Each probe is a separate child so one crash cannot hide the others, and the
// exit code is the worst of them: 2 (could not run) beats 1 (a check failed)
// beats 0, because "no browser" is not evidence about the map.
const { spawnSync } = require('node:child_process');
const path = require('node:path');

const PROBES = ['jiggle.js', 'freeze.js', 'placement.js', 'pan.js', 'style.js'];

let worst = 0;
const outcomes = [];
for (const probe of PROBES) {
  const { status } = spawnSync(process.execPath, [path.join(__dirname, probe)], { stdio: 'inherit' });
  outcomes.push([probe, status]);
  if (status === 2 || (status === 1 && worst !== 2)) worst = status;
}

console.log('\n=== summary ===');
for (const [probe, status] of outcomes) {
  console.log(`  ${status === 0 ? 'ok    ' : status === 2 ? 'skipped' : 'FAILED'} ${probe}`);
}
process.exit(worst);
