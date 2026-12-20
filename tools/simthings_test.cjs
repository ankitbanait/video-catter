// The Sim Things talking-head style: the cut, the storyboard checker, the rules and the sounds, without the app running.
const assert = require('assert'), fs = require('fs'), path = require('path'), os = require('os');
const S = path.join(__dirname, '../src/simthings'), P = require(S + '/plan.js'), GX = require(S + '/graphics.js'), CUT = require(S + '/cut.cjs'), SND = require(S + '/sound.cjs');
let n = 0; const ok = (v, m) => { assert(v, m); n++; };
const say = (t, gap = .4) => t.split(' ').map((w, i) => ({ text: w, start: +(i * gap).toFixed(2), end: +(i * gap + gap * .8).toFixed(2) }));
// ---- the cut: pauses go, framings take turns, every cut lands on a frame
{
  const rate = 16000, pcm = new Float32Array(rate * 10), on = [[.5, 2], [4, 6], [7.5, 9]]; for (const [a, b] of on) for (let i = a * rate; i < b * rate; i++) pcm[i] = Math.sin(i / 8) * .4;
  const words = on.flatMap(([a, b], k) => [0, 1, 2].map(i => ({ text: 'w' + k + i + (i === 2 ? '.' : ''), start: a + i * (b - a) / 3, end: a + (i + .9) * (b - a) / 3 })));
  const segs = CUT.editList([{ words, sound: pcm, rate, duration: 10 }], null); ok(segs.length === 3, 'three spoken runs give three shots, got ' + segs.length);
  ok(segs.map(s => s.kind).join() === 'wide,close,wide', 'wide and close take turns'); ok(segs.at(-1).t1 < 6.2, 'the pauses are gone'); for (const s of segs) ok(Math.abs(s.in * 25 - Math.round(s.in * 25)) < 1e-6, 'a cut lands on a frame');
}
// ---- the storyboard checker
const words = say('Hard take but this car is loud and it costs 35 lakh rupees for nothing at all today my friends so think again'), ctx = { duration: 12, words, shots: [{ t0: 0, t1: 4, kind: 'wide', hair: 420 }, { t0: 4, t1: 8, kind: 'close', hair: 300 }, { t0: 8, t1: 12, kind: 'wide', hair: 420 }], images: {} };
{
  const draft = P.check(P.rules(ctx), ctx); ok(draft.plan.blocks.length >= 3, 'the rules make a storyboard alone'); ok(draft.plan.blocks[0].t0 === 0 && Math.abs(draft.plan.blocks.at(-1).t1 - 12) < .01, 'it covers the whole cut');
  for (let i = 1; i < draft.plan.blocks.length; i++) ok(Math.abs(draft.plan.blocks[i].t0 - draft.plan.blocks[i - 1].t1) < .01, 'no gap between blocks');
  ok(draft.plan.blocks.some(b => b.els.some(e => e.kind === 'count' && e.to === 35)), 'a spoken number counts up');
  const again = P.check(draft.plan, ctx); ok(JSON.stringify(again.plan) === JSON.stringify(draft.plan), 'checking a checked storyboard changes nothing');
  const films = P.compile(draft.plan, { url: () => 'x' }); ok(films.length === draft.plan.blocks.length && films.every(b => b.els.length), 'every block compiles');
}
{ // text that would sit on the face moves up; an unsafe drawing is refused
  const bad = P.check({ title: 't', images: [], blocks: [{ id: 'a', t0: 0, route: 'host', els: [{ id: 'x', kind: 'text', type: 'host-hero', text: 'Loud', x: 540, y: 900, at: .5 }] }, { id: 'b', t0: 4.2, route: 'plate', els: [{ id: 's', kind: 'svg', svg: '<svg viewBox="0 0 10 10"><script>alert(1)</script><image href="https://x.test/a.png"/><rect width="5" height="5" onclick="x()"/></svg>', x: 540, y: 900, w: 300, at: 4.4 }, { id: 't', kind: 'text', type: 'hero', text: 'Safe <b>text</b>', x: 540, y: 500, at: 4.4 }] }] }, ctx);
  const t = bad.plan.blocks[0].els[0]; ok(t.y < 420, 'host text stays above the hair, got ' + t.y); const html = JSON.stringify(P.compile(bad.plan, { url: () => 'x' }));
  ok(!/<script|onclick|x\.test|<image/i.test(html), 'no script, handler or outside picture gets through'); ok(P.compile(bad.plan, { url: () => 'x' })[1].els.every(e => e.k === 'html' ? !/Safe/.test(e.html) : true), 'words are never sent as markup');
}
{ // little room above the hair: the two lines shrink and stack, they never cross
  const c = { ...ctx, shots: [{ t0: 0, t1: 12, kind: 'close', hair: 300 }] }, r = P.check({ blocks: [{ id: 'a', t0: 0, route: 'host', els: [{ id: 'l', kind: 'text', type: 'host-lead', text: 'But hear me', x: 540, y: 282, at: .5 }, { id: 'h', kind: 'text', type: 'host-hero', text: 'First.', x: 540, y: 388, at: 1, size: 130 }] }] }, c), [l, h] = r.plan.blocks[0].els;
  ok(l.y + l.size * .37 <= h.y - h.size * .37, 'the lines do not cross: ' + JSON.stringify([l.y, l.size, h.y, h.size])); ok(JSON.stringify(P.check(r.plan, c).plan) === JSON.stringify(r.plan), 'and stay put when checked again');
}
for (const bad of [null, {}, { blocks: [] }, { blocks: 'x' }]) { let threw = false; try { P.check(bad, ctx); } catch { threw = true; } ok(threw, 'an empty storyboard is refused'); }
// ---- graphics, rules, fonts, sounds
ok(/rgba\(120,40,70/.test(GX.KIT?.fade?.draw({ tint: 'dark' }) || GX.draw?.('fade', { tint: 'dark' }) || fs.readFileSync(S + '/graphics.js', 'utf8')), 'the dark wash is deep rose');
const md = fs.readdirSync(S + '/rules').filter(f => f.endsWith('.md')); ok(md.length === 5, 'five rule files'); for (const f of md) ok(!/—|Sim\b(?! Things)/.test(fs.readFileSync(path.join(S, 'rules', f), 'utf8')), f + ' names no person');
const css = fs.readFileSync(S + '/engine/fonts/fonts.css', 'utf8'); for (const m of css.matchAll(/url\(([^)]+)\)/g)) ok(fs.existsSync(path.join(S, 'engine/fonts', m[1].replace(/['"]/g, ''))), m[1] + ' is there'); ok(!/https?:/.test(css), 'no font comes from the network');
for (const k of ['Anton', 'InstrumentSerif', 'PinyonScript', 'PlayfairDisplay', 'Poppins']) ok(fs.existsSync(S + '/engine/fonts/OFL-' + k + '.txt'), k + ' has its licence');
{ const films = P.compile(P.check(P.rules(ctx), ctx).plan, { url: () => 'x' }), cues = SND.cuesFor(films, 12); ok(cues.length >= films.length, 'the cuts and words have sounds, got ' + cues.length); ok(cues.every(c => Number.isFinite(c.t) && c.t >= 0 && c.t <= 12), 'every sound is inside the film: ' + JSON.stringify(cues.filter(c => !(c.t >= 0 && c.t <= 12)))); }
{ // 0.19.1: a storyboard that never shows the person, or hides them for long, is sent back
  const c = { duration: 60, words: [], shots: [] }, plates = (n, host) => ({ blocks: Array.from({ length: n }, (_, i) => ({ id: 'b' + i, t0: i * 60 / n, route: host?.includes(i) ? 'host' : 'plate', els: [{ id: 't', kind: 'text', type: 'hero', text: 'Hi', x: 540, y: 500, at: i * 60 / n }] })) });
  const say = r => r.notes.map(x => x.text).join(' ');
  ok(/never on screen/.test(say(P.check(plates(12), c))), 'no host blocks: flagged');
  ok(/off screen for/.test(say(P.check(plates(12, [0, 1, 2, 11]), c))), 'a long stretch without the person: flagged');
  ok(!/never on screen|only \d+%|off screen for/.test(say(P.check(plates(12, [0, 3, 6, 9]), c))), 'a quarter on screen, every 15 s: not flagged');
}
{ // 0.19.1: a cast picture named after a person is sent back; roles are fine
  const c = { duration: 12, words: [], shots: [] }, mk = name => P.check({ images: [{ id: 'p', kind: 'cast', name, prompt: 'a paper cut-out man in a green vest' }], blocks: [{ id: 'a', t0: 0, route: 'host', els: [] }] }, c).notes.map(x => x.text).join(' ');
  ok(/named after a person/.test(mk('Kanjibhai Desai')), 'a person\u2019s name on a cast picture: flagged');
  ok(!/named after a person/.test(mk('Patel Uncle')) && !/named after a person/.test(mk('First motel owner')) && !/named after a person/.test(mk('Motel Owner')), 'roles are not flagged');
}
console.log('simthings ok: ' + n + ' checks');
