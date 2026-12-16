// A Sim Things film as editor layers: opening, the same picture back, changes, kept edits, taking a picture apart.
const assert = require('assert'), fs = require('fs'), path = require('path'), vm = require('vm'), S = path.join(__dirname, '../src'), P = require(S + '/simthings/plan.js'), M = require(S + '/engines/simlayers-v26.js');
let n = 0, ids = 0; const ok = (v, m) => { assert(v, m); n++; }, near = (a, b, m, d = .02) => ok(Math.abs(a - b) <= d, m + ': ' + a + ' is not ' + b), base = (start, end) => ({ id: 'e' + ++ids, kind: 'title', start, end }), throws = (f, m) => { let t = false; try { f(); } catch { t = true; } ok(t, m); };
const words = 'This car is loud and it costs thirty five lakh rupees for nothing at all today'.split(' ').map((text, i) => ({ text, start: i * .6, end: i * .6 + .5 }));
const ctx = { duration: 12, words, shots: [{ t0: 0, t1: 4, kind: 'wide', hair: 420 }, { t0: 4, t1: 12, kind: 'close', hair: 320 }] };
const raw = { title: 'Cars', images: [{ id: 'street', kind: 'set', name: 'street', prompt: 'a street' }, { id: 'car', kind: 'prop', name: 'car', prompt: 'a car' }], blocks: [
  { id: 'a', t0: 0, route: 'host', els: [{ id: 'x', kind: 'text', type: 'host-hero', text: 'Loud', x: 540, y: 300, at: .5 }] },
  { id: 'b', t0: 4.2, route: 'scene', picture: 'street', blur: 4, camera: { move: 'push', amount: 1.2 }, els: [{ id: 'c', kind: 'image', image: 'car', x: 400, y: 1300, w: 700, at: 4.4, r: 5 }, { id: 't', kind: 'text', type: 'hero', text: 'Too loud', x: 540, y: 420, at: 4.6, move: [{ at: 5.6, x: 600, y: 500, s: 1.2, ease: 'io' }] }] },
  { id: 'd', t0: 8, route: 'plate', bg: 'blush', els: [{ id: 'k', kind: 'count', to: 35, suffix: ' L', x: 540, y: 700, at: 8.2 }, { id: 'g', kind: 'graphic', graphic: 'chip', with: { text: 'price' }, x: 500, y: 1200, w: 300, at: 8.5 }, { id: 's', kind: 'svg', svg: '<svg viewBox="0 0 10 10"><text x="1" y="5">one</text><text x="1" y="9">two</text></svg>', x: 540, y: 1400, w: 400, at: 8.6 }] }] };
const plan = P.check(raw, ctx).plan, film = (p = plan, keys = { a: '1', b: '2', d: '3' }, speed = 1) => M.fromFilm({ plan: p, asset: id => 'asset-' + id, names: id => id, keys, base, speed });
{ // every thing on screen is a layer, and a layer nobody touched draws what the film draws
  const { els, scenes } = film(), blocks = P.compile(plan, { url: id => 'u:asset-' + id }); ok(scenes.length === 3, 'three scenes'); ok(els.length === 2 + 6, 'two backgrounds and six things, got ' + els.length);
  for (const b of blocks) for (const x of b.els) {
    const e = els.find(q => q.sim26.scene === b.id && q.sim26.src === x.id), B = M.block(e, { all: els, url: id => 'u:' + id }), y = B.els[0]; near(y.x, x.x, x.id + ' x'); near(y.y, x.y, x.id + ' y'); for (const k of ['k', 'w', 'size', 'an', 'st', 'text', 'src', 'to', 'suf', 'r', 'z']) ok(JSON.stringify(y[k]) === JSON.stringify(x[k]), x.id + ' keeps ' + k);
    near(M.clock(e, b.t0 + 1), 1, x.id + ' runs on its scene\'s clock', 1e-6); if (x.kf) ok(JSON.stringify(y.kf) === JSON.stringify(x.kf), x.id + ' keeps its path'); if (b.cam) ok(JSON.stringify(B.cam) === JSON.stringify(b.cam), x.id + ' rides the same camera');
    if (x.html) ok(y.html.replace(/url\(#[^)]*\)|id="[^"]*"/g, '') === x.html.replace(/url\(#[^)]*\)|id="[^"]*"/g, ''), x.id + ' is the same drawing');
  }
  const bg = els.find(e => M.isBg(e) && e.sim26.scene === 'b'), B = M.block(bg, { all: els, url: id => 'u:' + id }); ok(B.bgimg === 'u:asset-street' && B.bgblur === 4, 'the background keeps its picture and focus');
  const rows = M.tracks(els); ok(rows.every(t => t.group === 'graphics') && els.every(e => rows.some(t => t.id === e.trackId)), 'every layer has a row'); ok(rows[0].name.startsWith('Text') && rows.at(-1).name.startsWith('Background'), 'text on top, backgrounds below');
  for (const t of rows) { const l = els.filter(e => e.trackId === t.id).sort((a, b) => a.start - b.start); for (let i = 1; i < l.length; i++) ok(l[i].start >= l[i - 1].end - 1e-6, 'nothing overlaps in a row'); }
}
{ // changes are checked, whoever makes them
  const { els } = film(), of = s => els.find(e => e.sim26.src === s), bg = els.find(e => M.isBg(e) && e.sim26.scene === 'b'), all = els;
  M.set(of('t'), { text: 'Quiet', x: 30, size: 200, animation: 'pop', color: '#B4496A' }, { all }); const y = M.block(of('t'), { all }).els[0]; ok(y.text === 'Quiet' && y.size === 200 && y.an === 'pop' && y.paint === '#B4496A', 'words, size, entrance and colour'); near(y.x, 324, 'place'); near(y.kf[0][1].x, 384, 'a path goes along with its layer');
  M.set(of('c'), { move: { to_x: 80, to_y: 50, start: .5, seconds: 2, size: 1.5 } }, { all }); const m = M.moveOf(of('c')); near(m.d, 2, 'the move lasts two seconds'); near(M.block(of('c'), { all }).els[0].kf.at(-1)[1].x, 864, 'and ends where it was told to'); M.set(of('c'), { move: null }, { all }); ok(!M.moveOf(of('c')), 'and can be taken away');
  M.set(of('k'), { text: '42' }, { all }); ok(of('k').sim26.el.to === 42, 'a counter takes a number'); throws(() => M.set(of('k'), { text: 'many' }, { all }), 'and nothing else'); M.set(of('s'), { labels: [null, 'three <b>'] }, { all }); ok(M.labels(of('s'))[1].value === 'three <b>' && !/<b>/.test(M.block(of('s'), { all }).els[0].html), 'a drawing\'s words are text, not code'); M.set(of('g'), { text: 'cost' }, { all }); ok(/cost/.test(M.block(of('g'), { all }).els[0].html), 'a label\'s words');
  M.set(bg, { camera: 'pan_left' }, { all }); ok(all.filter(e => e.sim26.scene === 'b').every(e => e.sim26.cam.move === 'pan_left'), 'the whole scene shares a camera'); M.set(bg, { camera: 'storyboard' }, { all }); ok(bg.sim26.cam.move === 'push', 'and can have the storyboard\'s back'); M.set(bg, { zoom: 1.5, pan_x: 5000 }, { all }); ok(bg.sim26.px <= 540 * .5 + 90.1, 'a moved background never shows its edge');
  for (const bad of [{ animation: 'spin' }, { type: 'comic' }, { color: 'red' }, { camera: 'orbit' }, { picture: 'x' }]) throws(() => M.set(of('t'), bad, { all }), Object.keys(bad)[0] + ' is checked');
}
{ // a film made again keeps hand edits where the scene is the same
  const old = film(); M.set(old.els.find(e => e.sim26.src === 't'), { x: 20 }); const state = { speed: 1, elements: old.els, sim26: { scenes: old.scenes } }, r = M.carry(state, film(plan, { a: '1', b: '2', d: 'other' })); ok(r.kept.join() === 'a,b', 'the two unchanged scenes are kept, got ' + r.kept); near(r.els.find(e => e.sim26.src === 't').x, 20, 'with the edit'); ok(r.els.length === old.els.length, 'and nothing twice');
}
{ // a picture taken apart: each piece lies where it was
  const { els } = film(), bg = els.find(e => M.isBg(e) && e.sim26.scene === 'b'), was = bg.start, [c] = M.separated(bg, { background: { id: 'empty', name: 'street (background).png' }, width: 1080, height: 1920, parts: [{ box: [.5, .5, .25, .125], asset: { id: 'cut', name: 'car.png' } }] }, base);
  ok(bg.sim26.img === 'empty' && c.sim26.el.img === 'cut' && c.start === was && c.sim26.scene === 'b', 'the filled picture behind, the cut-out over it'); near(c.x, 50 + .125 * 114, 'across', .2); near(c.y, 50 + .0625 * 114, 'down', .2); near(c.sim26.el.w, .25 * 1080 * 1.14, 'at its size', .5); ok(c.sim26.el.an === 'none', 'and does not make an entrance');
}
{ // the storyboard: what a person placed stays exactly there
  const p = JSON.parse(JSON.stringify(plan)), e = p.blocks[0].els[0]; Object.assign(e, { x: 200, y: 1200, size: 300, hand: true }); const q = P.check(p, ctx).plan.blocks[0].els[0]; ok(q.x === 200 && q.y === 1200 && q.size === 300 && q.hand, 'not pulled back by the style\'s own limits'); delete e.hand; ok(P.check(p, ctx).plan.blocks[0].els[0].y !== 1200, 'which still hold for the rest');
  const notes = P.check({ ...raw, blocks: [raw.blocks[0], { ...raw.blocks[1], els: raw.blocks[1].els.slice(1) }, raw.blocks[2]] }, ctx).notes; ok(notes.some(x => /Nothing stands in this scene/.test(x.text)), 'a scene painted as one picture is pointed out');
}
{ // the assistant's tool, and the Styles page in a window that has no app behind it (an export)
  const t = require(S + '/connector/tools.cjs'), d = t.tools.find(x => x.name === 'set_film_layer'); ok(d && d.inputSchema.required.includes('element_id'), 'set_film_layer is there'); for (const k of P.CAMS) ok(d.inputSchema.properties.camera.enum.includes(k), k); if (t.problem) { ok(t.problem(d.inputSchema, { project_id: 'p1', element_id: 'e', x: 20, move: { to_x: 60, seconds: 1 } }) === null, 'a good call passes'); ok(t.problem(d.inputSchema, { project_id: 'p1', element_id: 'e', camera: 'orbit' }), 'a bad one does not'); }
  const w = { console }; w.window = w.globalThis = w; w.document = { addEventListener() { }, querySelector: () => null }; vm.runInNewContext(fs.readFileSync(S + '/simthings-v25.js', 'utf8'), w); ok(!w.simThingsV25, 'the Styles page stays out of an export window');
}
console.log('simlayers ok: ' + n + ' checks');
