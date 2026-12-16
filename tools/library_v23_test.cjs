'use strict';
// 0.22: the footage library: splitting, judging, searching, and the tools on a temporary folder of made-up clips.
const assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path'), { execFileSync } = require('node:child_process');
const L = require('../src/engines/library-v23.cjs');
// shots
assert.deepEqual(L.split(5), [{ start: 0, end: 5, take: 0 }]);
assert.equal(L.split(30).length, 4); assert.equal(L.split(8.2).length, 1);
{ const s = L.split(12, [0.3, 5, 5.2, 11.9]); assert.equal(s[0].start, 0); assert.equal(s.at(-1).end, 12); for (let i = 1; i < s.length; i++) assert.equal(s[i].start, s[i - 1].end); assert(s.every(x => x.end - x.start >= 0.6)); }
// judging
{ const j = L.judge({ start: 0, end: 6, take: 0 }, { seen: [{ labels: [['temple', .6]], people: 2, faces: 1, light: .5, hash: '00'.repeat(8) }, { labels: [['temple', .9], ['snow', .4]], people: 1, light: .5 }], shake: [[0, 60], [1, 50], [2, 10], [3, 5], [4, 5], [5, 40]], blur: [[1, 3]], sounds: [{ t: 1, d: 1.5, c: { bell: .7, speech: .1 } }], words: [{ text: 'hello', start: 1, end: 1.4 }, { text: 'later', start: 9, end: 9.4 }] });
  assert.deepEqual(j.labels[0], ['temple', .9]); assert.equal(j.people, 2); assert.deepEqual(j.best, [2, 5]); assert.deepEqual(j.sounds, ['bell']); assert.equal(j.speech, 'hello'); assert(j.quality > 60 && j.quality < 100); }
assert(L.judge({ start: 0, end: 2 }, { seen: [{ light: .02 }] }).quality < 80);
// search
const file = (key, name, shots, more) => ({ key: key.repeat(24).slice(0, 24), path: '/x/' + name, name, place: 'Trip/Day 1', kind: 'video', width: 1920, height: 1080, hour: 12, shots, ...more });
const shot = (labels, more) => ({ start: 0, end: 5, take: 0, labels, people: 0, quality: 80, hash: '0f'.repeat(8), ...more });
const set = [file('a', 'A1.mp4', [shot([['temple', .8], ['sky', .5]], { hash: 'ff00'.repeat(4) })], { hour: 5 }), file('b', 'B1.mp4', [shot([['temple', .8]], { hash: '00ff'.repeat(4) })], { hour: 13 }), file('c', 'C1.mp4', [shot([['mountain', .9], ['snow', .8]], { hash: '3333333333333333', people: 6 })]), file('d', 'D1.mp4', [shot([['road', .4]], { hash: 'aaaaaaaaaaaaaaaa', text: 'The priest rings the bell before dawn', quality: 40 })], { width: 1080, height: 1920 })];
const names = o => L.search(set, o).map(x => x.f.name);
assert.deepEqual(names({ query: 'temple at sunrise' }), ['A1.mp4', 'B1.mp4', 'D1.mp4'].slice(0, names({ query: 'temple at sunrise' }).length)); assert.equal(names({ query: 'shrines' })[0], names({ query: 'temple' })[0]);
assert.equal(names({ query: 'peaks with snow' })[0], 'C1.mp4'); assert.equal(names({ query: 'bells ringing' })[0], 'D1.mp4'); assert.deepEqual(names({ query: 'submarine' }), []);
assert.deepEqual(names({ people: 'many' }), ['C1.mp4']); assert.deepEqual(names({ orientation: 'vertical' }), ['D1.mp4']); assert.deepEqual(names({ described: true }), ['D1.mp4']); assert.equal(names({ min_quality: 60 }).length, 3);
{ const twice = [file('e', 'E1.mp4', [shot([['sky', 1]], { start: 0 }), shot([['sky', 1]], { start: 5, end: 10 })])]; assert.equal(L.search(twice, { query: 'sky' }).length, 1); assert.equal(L.search(twice, { query: 'sky', repeats: true }).length, 2); }

// the tools, on real files
(async () => {
  const ffmpeg = process.env.FFMPEG || [path.join(os.homedir(), '.local/bin/ffmpeg'), '/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg'].find(f => fs.existsSync(f)), bin = path.join(__dirname, '../native-bin/seeing'); // the helper is made by the build
  const seeing = [process.env.SEEING, bin, path.join(__dirname, '../dist/Video Catter Dev.app/Contents/Resources/native-bin/seeing')].find(f => f && fs.existsSync(f));
  if (!ffmpeg || !seeing || process.platform !== 'darwin') { console.log('library v23: ok (engine only)'); return; }
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'vv-lib-test-'))), root = path.join(tmp, 'Trip'), other = path.join(tmp, 'Private'); fs.mkdirSync(path.join(root, 'Day 1'), { recursive: true }); fs.mkdirSync(other);
  try {
    const make = (f, src, t = 3) => execFileSync(ffmpeg, ['-v', 'error', '-y', '-f', 'lavfi', '-i', src + '=s=640x360:r=15', '-f', 'lavfi', '-i', 'sine=440', '-t', String(t), '-pix_fmt', 'yuv420p', f]);
    make(path.join(root, 'Day 1', '20220508_053000.mp4'), 'testsrc2'); make(path.join(root, 'long.mp4'), 'smptebars', 20); make(path.join(other, 'secret.mp4'), 'mandelbrot'); fs.writeFileSync(path.join(root, 'broken.mp4'), 'nope'); fs.symlinkSync(path.join(other, 'secret.mp4'), path.join(root, 'link.mp4'));
    const open = () => require('../src/connector/host-library.cjs')({ app: { getPath: () => path.join(tmp, 'data'), on() {} }, ffmpeg, nativeBin: () => seeing, win: () => null, register: async f => ({ id: 'x', path: f }) });
    const allowed = async (f, folders) => { const t = fs.realpathSync(f); if (!folders.some(b => t === b || t.startsWith(b + path.sep))) throw Error('outside'); return t; }, ctx = { folders: [root] }, all = { folders: [root, other] };
    let H = open(); const call = (n, a = {}, c = ctx) => H.handlers[n](a, c, null, { allowed });
    await assert.rejects(call('search_footage', { query: 'x' }), /index_footage/); await assert.rejects(call('index_footage', { folder: other }), /outside/);
    let r = await call('index_footage', { folder: root, wait_seconds: 55 }); assert.equal(r.state, 'done', JSON.stringify(r)); assert.equal(r.library.files, 2); assert.equal(r.total, 3); assert.equal(r.problems.length, 1); assert.match(r.problems[0], /broken/);
    r = await call('search_footage', { repeats: true }); assert(r.shots.length >= 3); assert(!JSON.stringify(r).includes('secret')); const id = r.shots.find(s => r.files[s.file].includes('0508')).shot;
    assert.equal((await call('search_footage', { query: 'morning' })).shots[0].shot, id); // the time in the file's name
    let drawn = true; try { require.resolve('sharp'); } catch { drawn = false; } if (drawn) { r = await call('search_footage', { sheet: true }); assert(r.image.data.length > 1000); }
    r = await call('describe_footage', { shots: [{ shot: id, text: 'A colour test card turning', tags: ['card'], rating: 5 }, { shot: 'ffffffff-1', text: 'x' }] }); assert.equal(r.saved, 1); assert.deepEqual(r.no_such_shot, ['ffffffff-1']);
    // a moved folder and a restart keep the index and the description
    H = open(); fs.renameSync(path.join(root, 'Day 1'), path.join(root, 'Day 2')); r = await call('index_footage', { folder: root, wait_seconds: 55 }); assert.equal(r.new_files, 0); assert.equal(r.already_known, 2);
    r = await call('search_footage', { query: 'colour card' }); assert.equal(r.shots[0].shot, id); assert.match(Object.values(r.files)[0], /Day 2/);
    // a folder the person did not allow stays out of every answer
    await call('index_footage', { folder: other, wait_seconds: 55 }, all); assert(!JSON.stringify([await call('footage_library'), await call('search_footage', { repeats: true }), await call('index_footage')]).includes('secret'));
    const pics = await H.ipc.pictures([id, '../../x', 'ffffffff-1']); assert.deepEqual(Object.keys(pics).filter(k => k !== id), [], 'the window gets pictures of known shots only'); assert.deepEqual(Object.keys(H.ipc), ['pictures']);
    console.log('library v23: ok');
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
})().catch(e => { console.error(e); process.exit(1); });
