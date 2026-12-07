// Timeline interaction test: real mouse input into a running Dev build, checked against the editor state.
// Covers the 0.15.3 fixes: ruler click and scrub with and without a selection, trims at a cut, trims that
// survive a blur / pointer cancel / lost capture (only Esc reverts), empty space deselects, and the library
// tab and inspector after a deselect.
//
// Usage: start the Dev build with --remote-debugging-port=9333, open a project whose main track has at
// least two clips (a throwaway project, not real work), then: node tools/timeline_ui_test.mjs [port]
// Every edit it makes is undone. Exit code 0 when all checks pass.
const port = Number(process.argv[2] || 9333);
const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
const page = list.find(p => p.type === 'page' && p.url === 'visor://app/');
if (!page) { console.error('No Video Catter window on port ' + port); process.exit(2); }
const ws = new WebSocket(page.webSocketDebuggerUrl);
let id = 0; const pend = {};
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && pend[m.id]) { pend[m.id](m); delete pend[m.id]; } };
await new Promise(r => ws.onopen = r);
const ev = async x => (await send('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true })).result.result?.value;
const W = ms => new Promise(r => setTimeout(r, ms));
const mouse = (type, x, y, buttons) => send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons, clickCount: 1 });
const click = async (x, y) => { await mouse('mouseMoved', x, y, 0); await mouse('mousePressed', x, y, 1); await W(40); await mouse('mouseReleased', x, y, 0); await W(400); };
const drag = async (x0, y, x1, steps = 12) => { await mouse('mouseMoved', x0, y, 0); await mouse('mousePressed', x0, y, 1); for (let i = 1; i <= steps; i++) { await mouse('mouseMoved', x0 + (x1 - x0) * i / steps, y, 1); await W(25); } await mouse('mouseReleased', x1, y, 0); await W(450); };
const key = async k => { await send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code: k, windowsVirtualKeyCode: k === 'Escape' ? 27 : 0 }); await send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code: k, windowsVirtualKeyCode: k === 'Escape' ? 27 : 0 }); };
const geo = () => ev(`(()=>{const R=e=>{const r=e.getBoundingClientRect();return [r.left,r.right,r.top,r.bottom]};return {ruler:R(document.querySelector('#vt-tracks .vt-ruler')),blocks:[...document.querySelectorAll('#vt-tracks .vt-video .vt-block')].map(R),total:visorEditor.get().clips.reduce((a,c)=>a+(c.end-c.start)/(visorEditor.get().speed||1),0)}})()`);
const time = () => ev('visorEditor.get().time');
const clipsNow = () => ev('visorEditor.get().clips.map(c=>[c.start,c.end])');
const view = () => ev(`(()=>{const rail=[...document.querySelectorAll('.ed-tabs [data-panel].active')].map(b=>b.dataset.panel).join();return {panel:visorEditor.get().panel,rail,selected:document.querySelectorAll('#vt-tracks .vt-video .vt-block.selected').length}})()`);
let fails = 0;
const check = (name, ok, detail) => { console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail ? '  ' + detail : '')); if (!ok) fails++; };
const near = (a, b, tol) => Math.abs(a - b) <= tol;

let g = await geo();
if (g.blocks.length < 2) { console.error('Open a throwaway project with at least two clips on the main track.'); process.exit(2); }
const before = JSON.stringify(await clipsNow());
const ry = (g.ruler[2] + g.ruler[3]) / 2, mid = b => [(b[0] + b[1]) / 2, (b[2] + b[3]) / 2];
const at = f => g.ruler[0] + (g.ruler[1] - g.ruler[0]) * f;
const expectAt = x => (x - g.ruler[0]) / (g.ruler[1] - g.ruler[0]) * g.total;
const tol = g.total / (g.ruler[1] - g.ruler[0]) * 8; // 8 px, room for snapping to a cut
const empty = () => [g.blocks.at(-1)[1] + 30, mid(g.blocks[0])[1]];

// 1. ruler click and scrub, with and without a selected clip
await click(...empty());
let x = at(.3); await click(x, ry); check('ruler click, nothing selected', near(await time(), expectAt(x), tol), (await time()).toFixed(2) + ' vs ' + expectAt(x).toFixed(2));
await click(...mid(g.blocks[0])); g = await geo();
x = at(.5); await click(x, ry); check('ruler click, clip selected', near(await time(), expectAt(x), tol), (await time()).toFixed(2) + ' vs ' + expectAt(x).toFixed(2));
await click(...mid(g.blocks[0])); g = await geo();
x = at(.65); await drag(at(.2), ry, x); check('ruler scrub, clip selected', near(await time(), expectAt(x), tol), (await time()).toFixed(2) + ' vs ' + expectAt(x).toFixed(2));

// 2. empty space deselects and the inspector returns to Project, keeping the library tab
for (const tab of ['elements', 'audio', 'effects', 'media']) {
  const p = await ev(`(()=>{const r=document.querySelector('.ed-tabs [data-panel="${tab}"]').getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]})()`);
  await click(...p); g = await geo(); await click(...mid(g.blocks[0]));
  const s = await view(); await click(...empty()); const d = await view();
  check('select then empty click on ' + tab, s.panel === 'clip' && d.selected === 0 && d.panel === tab && d.rail === tab, JSON.stringify([s, d]));
}

// 3. trims at a cut with the clip selected (the + at the cut must not cover the edges)
g = await geo(); await click(...mid(g.blocks[0])); g = await geo();
let c0 = await clipsNow(); await drag(g.blocks[0][1] - 3, mid(g.blocks[0])[1], g.blocks[0][1] - 60);
let c1 = await clipsNow(); check('trim end of clip 1 at the cut', c1[0][1] < c0[0][1] - .1, c0[0][1].toFixed(2) + ' -> ' + c1[0][1].toFixed(2));
if (c1[0][1] !== c0[0][1]) { await ev('visorEditor.undo()'); await W(300); }
g = await geo(); await click(...mid(g.blocks[1])); g = await geo();
c0 = await clipsNow(); await drag(g.blocks[1][0] + 3, mid(g.blocks[1])[1], g.blocks[1][0] + 50);
c1 = await clipsNow(); check('trim start of clip 2 at the cut', c1[1][0] > c0[1][0] + .1, c0[1][0].toFixed(2) + ' -> ' + c1[1][0].toFixed(2));
if (c1[1][0] !== c0[1][0]) { await ev('visorEditor.undo()'); await W(300); }

// 4. interruptions keep the trim, Esc reverts it
for (const kind of ['blur', 'pointercancel', 'lostpointercapture', 'Escape']) {
  g = await geo(); const last = g.blocks.at(-1), y = mid(last)[1], x0 = last[1] - 3, n = g.blocks.length - 1;
  c0 = await clipsNow();
  await mouse('mouseMoved', x0, y, 0); await mouse('mousePressed', x0, y, 1);
  for (let i = 1; i <= 6; i++) { await mouse('mouseMoved', x0 - i * 6, y, 1); await W(25); }
  if (kind === 'blur') await ev(`window.dispatchEvent(new Event('blur'))`);
  else if (kind === 'Escape') await key('Escape');
  else await ev(`[...document.querySelectorAll('#vt-tracks .vt-video .vt-trim.end')].at(-1).dispatchEvent(new PointerEvent('${kind}',{bubbles:true,pointerId:1}))`);
  for (let i = 7; i <= 10; i++) { await mouse('mouseMoved', x0 - i * 6, y, 1); await W(25); }
  await mouse('mouseReleased', x0 - 60, y, 0); await W(450);
  c1 = await clipsNow(); const changed = Math.abs(c1[n][1] - c0[n][1]) > .01;
  check('trim then ' + kind, kind === 'Escape' ? !changed : changed, c0[n][1].toFixed(2) + ' -> ' + c1[n][1].toFixed(2));
  if (changed) { await ev('visorEditor.undo()'); await W(300); }
}

const after = JSON.stringify(await clipsNow());
check('project left as it was', after === before);
console.log(fails ? fails + ' failed' : 'all passed');
ws.close(); process.exit(fails ? 1 : 0);
