'use strict';
// The hidden export window loads the same page scripts as the app but has no bridge (window.native is not there).
// A script that calls the bridge while it loads stops that window from starting, and with it every export and
// every frame-based tool. Each page script below must load in such a window without throwing.
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const FILES = ['styles-j.js', 'simthings-v25.js', 'podcast-v17.js', 'chat-v18.js', 'assistants-v25.js'];
let failed = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) failed++; };
for (const f of FILES) {
  const el = () => new Proxy(function () { }, { get: (t, k) => k === 'length' ? 0 : k === Symbol.iterator ? function* () { } : k === 'then' ? undefined : () => null, apply: () => null });
  const document = { querySelector: () => null, querySelectorAll: () => [], addEventListener() { }, createElement: el, body: { append() { } }, documentElement: { classList: { add() { }, toggle() { } } } };
  const win = { document, addEventListener() { }, removeEventListener() { }, localStorage: { getItem: () => null, setItem() { } }, location: { search: '?render' }, setInterval: () => 0, setTimeout: () => 0, clearTimeout() { }, MutationObserver: class { observe() { } }, navigator: {}, console, performance: { now: () => 0 }, URLSearchParams, queueMicrotask() { } };
  win.window = win; win.globalThis = win; let err = null, late = null;
  const onLate = e => { late = e; }; process.once('unhandledRejection', onLate);
  try { vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'src', f), 'utf8'), win, { filename: f }); } catch (e) { err = e; }
  ok(!err, f + ' loads in a window without the bridge' + (err ? ' (' + err.message + ')' : ''));
}
setTimeout(() => { console.log(failed ? failed + ' failed' : 'all passed'); process.exit(failed ? 1 : 0); }, 50);
