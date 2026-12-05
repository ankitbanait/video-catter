'use strict';
// Round 4, Phase K (14.4 A5): fails when startup gets slower. Runs the startup benchmark in the built Dev app several
// times (tools/bench.sh startup), takes the median of each mark and compares it with tools/startup-baseline.json.
// A mark fails when it is more than 25% and more than 60 ms over its baseline (small numbers wobble run to run).
// There is no CI for this project yet, so run it after a build:   python3 -I tools/build.py && node tools/startup_check.cjs
// Save the current numbers as the new baseline:                    node tools/startup_check.cjs --save
const { execFileSync } = require('node:child_process'), fs = require('node:fs'), path = require('node:path');
const root = path.join(__dirname, '..'), file = path.join(__dirname, 'startup-baseline.json');
const runs = Number(process.env.RUNS) || 5, keys = ['appReadyMs', 'windowMs', 'readyToShowMs', 'pageStartMs', 'readyMs', 'workspaceReadyMs'];

const results = [];
for (let i = 0; i < runs + 1; i++) { // the first run warms the disk cache and is not counted
  const text = execFileSync(path.join(__dirname, 'bench.sh'), ['startup'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 120e3 });
  const line = text.split('\n').find(l => l.includes('"bench":"startup"'));
  if (!line) { console.error('The startup benchmark printed nothing. Is dist/Video Catter Dev.app built?'); process.exit(2); }
  if (i) results.push(JSON.parse(line));
}
const median = k => { const v = results.map(r => r[k]).filter(Number.isFinite).sort((a, b) => a - b); return v.length ? v[Math.floor(v.length / 2)] : null; };
const now = Object.fromEntries(keys.map(k => [k, median(k)]));

if (process.argv.includes('--save') || !fs.existsSync(file)) {
  fs.writeFileSync(file, JSON.stringify({ saved: new Date().toISOString().slice(0, 10), runs, ...now }, null, 2) + '\n');
  console.log('baseline saved', now); process.exit(0);
}
const base = JSON.parse(fs.readFileSync(file, 'utf8'));
let failed = 0;
for (const k of keys) {
  const b = base[k], v = now[k];
  const bad = Number.isFinite(b) && Number.isFinite(v) && v > b * 1.25 && v - b > 60;
  console.log((bad ? 'SLOWER ' : 'ok     ') + k.padEnd(18) + String(v).padStart(6) + ' ms   (baseline ' + b + ')');
  if (bad) failed++;
}
console.log(failed ? failed + ' startup marks got slower' : 'startup within the baseline'); process.exit(failed ? 1 : 0);
