'use strict';
// Round 4, Phase J: Styles downloads and the style job model, against a test server on this computer.
// Needs dist-styles/ (node tools/build_styles.cjs). Run: node tools/styles_test.cjs
const fs = require('node:fs'), fsp = require('node:fs/promises'), path = require('node:path'), os = require('node:os'), http = require('node:http'), crypto = require('node:crypto');
const { createPacks } = require('../src/styles/packs.cjs'), { createJobs } = require('../src/styles/jobs.cjs');
let failed = 0; const ok = (cond, what) => { console.log((cond ? 'ok   ' : 'FAIL ') + what); if (!cond) failed++; };
const DIST = path.join(__dirname, '..', 'dist-styles');

(async () => {
  const home = await fsp.mkdtemp(path.join(os.tmpdir(), 'vv-styles-'));
  // A server that can cut a download short once, and that honours Range.
  let cutOnce = null, ranges = [], corrupt = null;
  const server = http.createServer(async (req, res) => {
    const name = decodeURIComponent(req.url.slice(1)), file = path.join(DIST, name);
    if (!fs.existsSync(file)) { res.writeHead(404); return res.end(); }
    let buf = await fsp.readFile(file); if (corrupt === name) { buf = Buffer.from(buf); buf[0] ^= 1; }
    const m = /bytes=(\d+)-/.exec(req.headers.range || ''); if (m) ranges.push(name + '@' + m[1]);
    const start = m ? +m[1] : 0, body = buf.subarray(start);
    res.writeHead(m ? 206 : 200, { 'Content-Length': body.length, ...(m ? { 'Content-Range': `bytes ${start}-${buf.length - 1}/${buf.length}` } : {}) });
    if (cutOnce === name) { cutOnce = null; res.write(body.subarray(0, Math.floor(body.length / 2))); return setTimeout(() => res.destroy(), 30); }
    res.end(body);
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const feed = 'http://127.0.0.1:' + server.address().port + '/styles-manifest.json';
  try {
    const manifest = JSON.parse(await fsp.readFile(path.join(DIST, 'styles-manifest.json'), 'utf8')), entry = manifest.styles.find(s => s.id === 'paper-collage');
    ok(entry && entry.files.every(f => /^[a-f0-9]{64}$/.test(f.sha256)), 'manifest: every file has a SHA-256');

    // no address: a plain message, nothing is fetched
    const none = createPacks({ dir: path.join(home, 'none'), feed: '' });
    ok(/not published yet/.test((await none.status()).error), 'no download address: says Styles are not published yet');

    // a pinned list: only a list whose SHA-256 is pinned is used
    const listHash = crypto.createHash('sha256').update(await fsp.readFile(path.join(DIST, 'styles-manifest.json'))).digest('hex');
    const wrongPin = createPacks({ dir: path.join(home, 'pinned-wrong'), feed, pins: ['0'.repeat(64)] });
    ok(/has changed since this version/.test((await wrongPin.status()).error || ''), 'pinned: a list that does not match the pin is refused');
    const rightPin = createPacks({ dir: path.join(home, 'pinned-right'), feed, pins: [listHash] });
    ok((await rightPin.status()).available.length === 1, 'pinned: the list that matches the pin is used');

    const packs = createPacks({ dir: path.join(home, 'styles'), feed });
    const st = await packs.status();
    ok(st.available.length === 1 && st.available[0].id === 'paper-collage' && st.available[0].installed === null && st.available[0].size === entry.size, 'status: Paper collage listed, not installed, with its size');

    // interrupted download resumes where it stopped
    const big = entry.files.slice().sort((a, b) => b.size - a.size)[0];
    cutOnce = big.url; const seen = [];
    const first = await packs.install('paper-collage', p => seen.push(p.done)).then(() => null, e => e);
    ok(first && /continues where it left off/.test(first.message), 'download cut short: plain message (' + (first && first.message) + ')');
    const part = path.join(home, 'styles', 'downloads', 'paper-collage-' + entry.version, big.path);
    const partial = fs.existsSync(part) ? fs.statSync(part).size : 0;
    ok(partial > 0 && partial < big.size, 'the partial file is kept (' + partial + ' of ' + big.size + ' bytes)');
    ranges = [];
    const rec = await packs.install('paper-collage', p => seen.push(p.done));
    ok(ranges.includes(big.url + '@' + partial), 'second try asks only for the rest (Range: bytes=' + partial + '-)');
    ok(seen.length > 2 && seen.at(-1) === entry.size, 'progress reported up to the full size');
    ok(rec.version === entry.version && fs.existsSync(path.join(rec.dir, 'engine', 'collage.js')), 'installed into its own folder');
    ok(!fs.existsSync(path.join(rec.dir, 'bin')) || fs.readdirSync(path.join(rec.dir, 'bin')).every(n => (fs.statSync(path.join(rec.dir, 'bin', n)).mode & 0o111) === 0), 'nothing in a downloaded pack is made runnable');
    ok(!fs.existsSync(path.join(home, 'styles', 'downloads', 'paper-collage-' + entry.version)), 'download folder cleaned up');
    for (const f of entry.files) { const h = crypto.createHash('sha256').update(await fsp.readFile(path.join(rec.dir, f.path))).digest('hex'); if (h !== f.sha256) { ok(false, 'installed file matches: ' + f.path); break; } }
    ok(true, 'every installed file matches its SHA-256');
    ok((await packs.status()).available[0].installed === entry.version, 'status: installed version shown');
    const got = await packs.get('paper-collage'); ok(got.style.name === 'Paper collage' && !/vox/i.test(got.style.name), 'style.json read; named "Paper collage"');

    // a file that does not match its check is thrown away
    await packs.remove('paper-collage');
    ok(!fs.existsSync(rec.dir) && (await packs.status()).available[0].installed === null, 'Remove deletes the pack');
    corrupt = entry.files.find(f => f.path === 'engine/motion.js').url;
    const bad = await packs.install('paper-collage').then(() => null, e => e);
    ok(bad && /did not match its check/.test(bad.message) && !(await packs.get('paper-collage')), 'a changed file is refused and nothing is installed');
    corrupt = null;

    // a manifest that points outside the pack folder is refused
    ok((() => { try { packs.checkManifest({ format: 1, styles: [{ id: 'x', version: '1.0.0', files: [{ path: '../evil', size: 1, sha256: 'a'.repeat(64), url: 'x' }] }] }); return false; } catch (e) { return /unsafe place/.test(e.message); } })(), 'manifest with "../" is refused');

    // ---- jobs ----
    await packs.install('paper-collage'); const style = (await packs.get('paper-collage')).style;
    const jobs = createJobs({ dir: path.join(home, 'styles') });
    ok(await jobs.create({ style: 'paper-collage', styleVersion: '1', styleDef: style, answers: { ai: 'local' } }).then(() => false, e => /topic or paste a script/.test(e.message)), 'a job needs a topic or a script');
    const script = 'Sunlight looks white, but it is every colour mixed together. At noon the short blue waves bounce around the sky. At sunset the light travels through far more air. Only the reds and oranges make it to your eyes. So a sunset is light taking the long way home.';
    const job = await jobs.create({ style: 'paper-collage', styleVersion: style.version, styleDef: style, answers: { ai: 'local', script, length: 20, shape: '9:16', narration: 'none' } });
    job.plan = jobs.localPlan(job, style);
    ok(job.plan.shots.length >= 3 && job.plan.shots.every(s => s.word && s.word.length <= 14 && s.line), 'local plan: ' + job.plan.shots.length + ' shots, each with a line and a word (' + job.plan.shots.map(s => s.word).join(', ') + ')');
    ok(job.plan.shots.map(s => s.line).join(' ') === script, 'local plan keeps the script word for word');
    const t = jobs.timeShots(job, [], 0), shots = job.plan.shots;
    ok(Math.abs(t[shots.at(-1).id].end - 20) < 0.01 && shots.every((s, i) => i === 0 || t[s.id].start === t[shots[i - 1].id].end), 'no narration: shots back to back, film is 20 s');
    // with a voice: fake word times, 0.35 s a word
    let clock = 0.4; const words = script.split(/\s+/).map(w => { const x = { text: w, start: +clock.toFixed(2), end: +(clock + 0.3).toFixed(2) }; clock += 0.35; return x; });
    const tv = jobs.timeShots(job, words, clock + 0.5);
    ok(shots.every((s, i) => i === 0 || Math.abs(tv[s.id].start - (words.find(w => w.text === s.line.split(' ')[0] && w.start >= tv[shots[i - 1].id].start + 0.2)?.start - 0.15)) < 0.02), 'voice: each shot starts just before its first spoken word');
    ok(shots.every(s => { const w = tv[s.id].words.find(x => x.text.toUpperCase().replace(/[^A-Z]/g, '') === s.word.replace(/[^A-Z]/g, '')); return w && Math.abs(tv[s.id].wordAt - w.start) < 0.01; }), 'voice: each shot\'s word lands when it is said');
    // plan checks
    const bad1 = (p, re, what) => ok((() => { try { jobs.checkPlan(p, job, style); return false; } catch (e) { return re.test(e.message); } })(), what);
    bad1({ shots: [{ line: 'a', word: 'A' }] }, /2 to 30 shots/, 'plan: too few shots refused');
    bad1({ shots: [{ line: 'a b', word: '' }, { line: 'c', word: 'C' }] }, /needs a "word"/, 'plan: missing word refused');
    bad1({ shots: [{ line: 'a', word: 'A', images: [{ image_id: 'img-9' }] }, { line: 'c', word: 'C' }] }, /was not added/, 'plan: unknown picture refused');
    const kept = jobs.checkPlan({ shots: [{ id: shots[0].id, line: 'x', word: 'X', paper: '#ffffff', accent: 'red' }, { id: 'shot-zzzz', line: 'y', word: 'Y' }] }, job, style);
    ok(kept.shots[0].id === shots[0].id && kept.shots[1].id !== 'shot-zzzz' && kept.shots[0].paper === '#ffffff' && !kept.shots[0].accent, 'plan: existing shot ids kept, unknown ids replaced, bad colours dropped');
    // notes
    const note = jobs.addNote(job, { text: 'Bigger word here', time: 3.2, shot: shots[1].id, drawing: '<svg viewBox="0 0 10 10"><path d="M0 0L5 5"/></svg>' });
    const evil = jobs.addNote(job, { text: 'x', drawing: '<svg onload="alert(1)"></svg>' });
    ok(note.drawing && note.status === 'open' && evil.drawing === null, 'notes: a drawing is kept as SVG; one with script is dropped');
    await jobs.write(job); const again = createJobs({ dir: path.join(home, 'styles') });
    ok((await again.read(job.id)).notes.length === 2 && (await again.list())[0].id === job.id, 'job saved to disk and read back');
  } finally { server.close(); await fsp.rm(home, { recursive: true, force: true }); }
  console.log(failed ? failed + ' failed' : 'all passed'); process.exit(failed ? 1 : 0);
})();
