'use strict';
// "My sound library" (engines/sound-library.cjs): indexes a generated folder tree of sounds with the bundled FFmpeg in a
// temporary folder and removes it after. Plain node: node tools/sound_library_test.cjs
// VENDOR=<folder with node_modules> (default vendor/node_modules), FFMPEG=<ffmpeg to use instead of ffmpeg-static>.
const path = require('path'), fs = require('fs'), os = require('os'), assert = require('node:assert'), { spawn, execFileSync } = require('child_process');
const vendor = process.env.VENDOR || path.join(__dirname, '..', 'vendor', 'node_modules');
const ffmpeg = process.env.FFMPEG || require(path.join(vendor, 'ffmpeg-static'));
const L = require('../src/engines/sound-library.cjs');
const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'vc-sfxlib-'))), at = (...p) => path.join(dir, ...p);
const ff = (out, ...a) => { fs.mkdirSync(path.dirname(out), { recursive: true }); execFileSync(ffmpeg, ['-hide_banner', '-nostdin', '-v', 'error', '-y', ...a, out]); };
// The same shape as run() in src/main.cjs: (bin, args, onData, input, onErrorData) -> stdout Buffer. Counts calls.
let calls = 0;
function run(bin, args, onData, input, onErrorData) {
  calls++;
  return new Promise((resolve, reject) => {
    const p = spawn(bin, args, { windowsHide: true }), chunks = []; let err = '';
    p.stdin.on('error', () => {}); p.stdin.end(input || '');
    p.stdout.on('data', d => { chunks.push(d); onData?.(d); }); p.stderr.on('data', d => { err = (err + d).slice(-16000); onErrorData?.(d); });
    p.on('error', reject); p.on('close', code => code === 0 ? resolve(Buffer.concat(chunks)) : reject(Error(err || 'Processing failed (' + code + ')')));
  });
}
let failed = 0; const ok = async (name, fn) => { try { await fn(); console.log('ok  ', name); } catch (e) { failed++; console.log('FAIL', name, '\n  ', e.stack.split('\n').slice(0, 3).join('\n   ')); } };

(async () => {
  try {
    const lib = at('Library');
    // quiet noise with one click at 0.437 s
    ff(path.join(lib, 'Whooshes', 'Cinematic Whoosh 03.wav'), '-f', 'lavfi', '-i', "aevalsrc='0.02*(random(0)-0.5)+0.9*between(t,0.437,0.4375)':s=44100:d=1.2");
    ff(path.join(lib, 'Whooshes', 'Fast Swoosh_07.wav'), '-f', 'lavfi', '-i', 'anoisesrc=d=0.4:a=0.3');
    ff(path.join(lib, 'Whooshes', 'Long Whoosh 01.wav'), '-f', 'lavfi', '-i', 'anoisesrc=d=3:a=0.3');
    ff(path.join(lib, '0440cf95-Epic-Risers', 'Epic Riser_01.mp3'), '-f', 'lavfi', '-i', "aevalsrc='0.5*t/2*sin(2*PI*(200+300*t)*t)':s=44100:d=2");
    ff(path.join(lib, 'UI Sounds', 'Digital Click - 8.wav'), '-f', 'lavfi', '-i', 'sine=f=2000:d=0.08');
    ff(path.join(lib, 'UI Sounds', 'Page 10 - Whoosh_ Swish Sounds_5.wav'), '-f', 'lavfi', '-i', 'anoisesrc=d=0.6:a=0.2');
    ff(path.join(lib, 'Ocular', 'DSGNWhsh_Short Whip, Short Whoosh 10_Ocular Sounds_Quick Whips_The Complete Whooshes Collection.wav'), '-f', 'lavfi', '-i', 'anoisesrc=d=0.5:a=0.2');
    ff(path.join(lib, 'Powerful Braaams', 'DSGNBram_Quick Low Pitch Synth Oneshot, Key C#_Ocular Sounds_Powerful Braaams_The Complete Impacts Collection.wav'), '-f', 'lavfi', '-i', 'sine=f=55:d=1.5');
    // 40 s of music at 120 BPM: only the first 60 s would be read, the length still comes from the header
    ff(path.join(lib, 'Music Pack', 'Suspense & Dark', '01 - Night Chase.mp3'), '-f', 'lavfi', '-i', "aevalsrc='0.6*sin(2*PI*110*t)*exp(-20*mod(t,0.5))':s=44100:d=40");
    ff(path.join(lib, '__MACOSX', 'Whooshes', '._Cinematic Whoosh 03.wav'), '-f', 'lavfi', '-i', 'sine=d=0.2');
    ff(path.join(lib, 'Whooshes', '._Cinematic Whoosh 03.wav'), '-f', 'lavfi', '-i', 'sine=d=0.2');
    fs.writeFileSync(path.join(lib, 'Whooshes', '.DS_Store'), 'x');
    fs.writeFileSync(path.join(lib, 'READ_ME.txt'), 'not a sound');
    fs.writeFileSync(path.join(lib, 'Whooshes', 'Broken Whoosh.wav'), Buffer.concat([Buffer.from('RIFF\x10\x00\x00\x00WAVEjunk'), Buffer.alloc(300, 7)]));

    const file = at('userData', 'sound-library.json'), make = () => L.createLibrary({ file, ffmpeg, run });
    let S = make(), progress = [];
    const folder = await S.addFolder(lib, { kind: 'auto' }, p => progress.push(p));
    const all = S.search({ limit: 500 }), by = n => all.find(i => i.name === n);
    console.log('     items:', all.map(i => `${i.name} [${i.category}/${i.kind} ${i.duration}s]`).join('; '));

    await ok('indexes the sounds and skips __MACOSX, ._ files, .DS_Store and other files', () => {
      assert.equal(folder.count, 9); assert.equal(all.length, 9); assert.deepEqual(folder.kinds, { sfx: 8, music: 1 });
      assert.ok(all.every(i => !i.path.includes('__MACOSX') && !path.basename(i.path).startsWith('.')));
    });
    await ok('a corrupt file is skipped and counted', () => { assert.equal(folder.errors, 1); assert.equal(S.folders()[0].errors, 1); });
    await ok('progress reports done of total with the file', () => { const last = progress[progress.length - 1]; assert.equal(last.done, 10); assert.equal(last.total, 10); assert.equal(typeof last.file, 'string'); });
    await ok('clean names', () => {
      for (const n of ['Cinematic Whoosh 03', 'Epic Riser 01', 'Digital Click 8', 'Whoosh Swish Sounds 5', 'Short Whip, Short Whoosh 10', 'Quick Low Pitch Synth Oneshot, Key C#', 'Night Chase', 'Fast Swoosh 07']) assert.ok(by(n), 'missing name ' + n);
      assert.equal(L.cleanName('0440cf95-Epic-Risers.wav'), 'Epic Risers'); assert.equal(L.cleanName('glitch 01.wav'), 'Glitch 01'); assert.equal(L.cleanName('FIRE 8.wav'), 'Fire 8');
    });
    await ok('categories and kind', () => {
      assert.equal(by('Cinematic Whoosh 03').category, 'Whoosh'); assert.equal(by('Fast Swoosh 07').category, 'Whoosh');
      assert.equal(by('Epic Riser 01').category, 'Riser'); assert.equal(by('Digital Click 8').category, 'Click');
      assert.equal(by('Whoosh Swish Sounds 5').category, 'Whoosh'); assert.equal(by('Quick Low Pitch Synth Oneshot, Key C#').category, 'Impact');
      const m = by('Night Chase'); assert.equal(m.kind, 'music'); assert.equal(m.category, 'Music'); assert.ok(m.tags.includes('suspense') && m.tags.includes('dark'), m.tags.join());
      assert.ok(!by('Epic Riser 01').tags.includes('0440cf95')); assert.ok(by('Epic Riser 01').tags.includes('epic'));
      assert.equal(L.describe('Subdrop Low/SD_Low_01.wav', '450 cinematic sound effects').category, 'Impact');
      assert.equal(L.describe('Doors, windows and keys/closing cabinet door.wav', 'Pack').category, 'Foley');
      assert.equal(L.describe('Misc/tmpq7mpzzl9 (1).mp3', 'Stuff').category, 'Foley');
      assert.equal(L.describe('memes/faaah.mp3', 'x').category, 'Meme');
    });
    await ok('duration, loudness, waveform, bpm', () => {
      const w = by('Cinematic Whoosh 03'); assert.ok(Math.abs(w.duration - 1.2) < 0.02, w.duration); assert.equal(w.waveform.length, 64);
      assert.ok(w.waveform.every(v => v >= 0 && v <= 1)); assert.equal(Math.max(...w.waveform), 1); assert.equal(typeof w.loudness, 'number');
      const m = by('Night Chase'); assert.ok(Math.abs(m.duration - 40) < 0.2, m.duration); assert.ok(Math.abs(m.bpm - 120) < 3, m.bpm);
    });
    await ok('peakAt lands within 20 ms of the click', () => { const p = by('Cinematic Whoosh 03').peakAt; console.log('     peakAt', p, '(click at 0.437)'); assert.ok(Math.abs(p - 0.437) <= 0.02, p); });
    await ok('search: exact category first, shorter sfx first, deterministic', () => {
      const r = S.search({ query: 'whoosh' }); console.log('     whoosh ->', r.map(i => i.name + ' ' + i.score).join(' | '));
      assert.ok(r.slice(0, 5).every(i => i.category === 'Whoosh')); assert.equal(r[0].name, 'Fast Swoosh 07');
      const d = r.filter(i => i.category === 'Whoosh').map(i => i.duration); assert.deepEqual(d, [...d].sort((a, b) => a - b));
      assert.deepEqual(S.search({ query: 'whoosh' }).map(i => i.id), r.map(i => i.id));
      assert.equal(S.search({ query: 'swish' })[0].category, 'Whoosh');
      assert.equal(S.search({ query: 'epic riser' })[0].name, 'Epic Riser 01');
      assert.equal(S.search({ query: 'dark suspense' })[0].name, 'Night Chase');
      assert.equal(S.search({ query: 'धमाका' })[0].category, 'Impact');
      assert.deepEqual(S.search({ kind: 'music' }).map(i => i.name), ['Night Chase']);
      assert.ok(S.search({ query: 'whoosh', maxDuration: 1 }).every(i => i.duration <= 1));
      assert.ok(S.search({ query: 'whoosh', minDuration: 2 }).every(i => i.duration >= 2));
      assert.ok(!S.search({ query: 'whoosh', excludeIds: [r[0].id] }).some(i => i.id === r[0].id));
      assert.ok(S.search({ category: 'riser' }).every(i => i.category === 'Riser'));
      assert.equal(S.search({ query: 'zzzqqq' }).length, 0);
    });
    await ok('similar(): same category, closest length first', () => {
      const w = by('Cinematic Whoosh 03'), s = S.similar(w.id, 5); console.log('     similar ->', s.map(i => i.name).join(' | '));
      assert.ok(s.length >= 3 && s.every(i => i.category === 'Whoosh' && i.id !== w.id));
      assert.ok(Math.abs(Math.log(s[0].duration / w.duration)) <= Math.abs(Math.log(s[s.length - 1].duration / w.duration)));
    });
    await ok('item() and stable ids', () => { const w = by('Epic Riser 01'); assert.deepEqual(S.item(w.id).waveform, w.waveform); assert.equal(S.item('nope'), null); });
    await ok('the index survives a restart (written atomically, loaded lazily)', async () => {
      await S.flush(); const data = JSON.parse(fs.readFileSync(file, 'utf8')); assert.equal(data.version, 1);
      assert.ok(!fs.readdirSync(path.dirname(file)).some(n => n.endsWith('.tmp')));
      const T = make(); assert.equal(T.search({ limit: 500 }).length, 9); const w = by('Cinematic Whoosh 03'); assert.deepEqual(T.item(w.id).waveform, w.waveform);
    });
    await ok('rescan reuses unchanged files (no ffmpeg calls) and reads changed and new ones', async () => {
      S = make(); calls = 0; await S.rescan(folder.id); assert.equal(calls, 0, 'calls for an unchanged folder: ' + calls);
      ff(path.join(lib, 'Whooshes', 'Fast Swoosh_07.wav'), '-f', 'lavfi', '-i', 'anoisesrc=d=0.9:a=0.3');
      ff(path.join(lib, 'Coins', 'Cash Register.wav'), '-f', 'lavfi', '-i', 'sine=f=1500:d=0.3');
      calls = 0; const f = await S.rescan(folder.id); assert.equal(calls, 2); assert.equal(f.count, 10);
      assert.ok(Math.abs(S.search({ query: 'fast swoosh' })[0].duration - 0.9) < 0.02); assert.equal(S.search({ query: 'cash' })[0].category, 'Cash');
    });
    await ok('use() hands the checked real path to register()', async () => {
      const got = []; const U = L.createLibrary({ file, ffmpeg, run, register: p => { got.push(p); return { id: 'x' }; } });
      const it = U.search({ query: 'riser' })[0]; await U.use(it.id); assert.deepEqual(got, [it.path]);
    });
    await ok('a missing folder is marked and its items are skipped', async () => {
      const moved = at('Moved'); fs.renameSync(lib, moved);
      assert.equal(S.available()[0].missing, true); assert.equal(S.folders()[0].missing, true);
      assert.equal(S.search({ query: 'whoosh' }).length, 0); await assert.rejects(S.rescan(folder.id), /cannot be found/);
      fs.renameSync(moved, lib); assert.equal(S.available()[0].missing, false); assert.ok(S.search({ query: 'whoosh' }).length > 0);
    });
    await ok('refuses "/", the home folder, system folders, files and folders inside a library folder', async () => {
      await assert.rejects(S.addFolder('/'), /whole drive/); await assert.rejects(S.addFolder(os.homedir()), /home folder/);
      if (process.platform !== 'win32') { await assert.rejects(S.addFolder('/System'), /system folder/); await assert.rejects(S.addFolder('/usr/lib'), /system folder/); await assert.rejects(S.addFolder('/Library'), /system folder/); }
      await assert.rejects(S.addFolder(path.join(lib, 'Whooshes', 'Long Whoosh 01.wav')), /not a file/);
      await assert.rejects(S.addFolder(path.join(lib, 'Whooshes')), /already in your library/);
      await assert.rejects(S.addFolder(at('nope')), /cannot be found/);
      await assert.rejects(S.addFolder(lib, { kind: 'bad' }), /auto, sfx or music/);
    });
    await ok('removeFolder()', async () => { assert.equal(await S.removeFolder(folder.id), true); assert.equal(S.folders().length, 0); assert.equal(S.search().length, 0); assert.equal(await S.removeFolder(folder.id), false); });

    // timing: 200 one-second files
    const bulk = at('Bulk', 'Clicks');
    ff(at('one.wav'), '-f', 'lavfi', '-i', 'anoisesrc=d=1:a=0.2'); fs.mkdirSync(bulk, { recursive: true });
    for (let i = 0; i < 200; i++) fs.copyFileSync(at('one.wav'), path.join(bulk, `Click ${String(i).padStart(3, '0')}.wav`));
    calls = 0; const t0 = Date.now(), b = await S.addFolder(at('Bulk')), secs = (Date.now() - t0) / 1000;
    console.log(`     indexed ${b.count} one-second files in ${secs.toFixed(2)} s (${Math.round(b.count / secs)} files a second, ${calls} ffmpeg calls)`);
    await ok('timing run indexed all 200', () => { assert.equal(b.count, 200); assert.equal(b.errors, 0); });
    const t1 = Date.now(); for (let i = 0; i < 100; i++) S.search({ query: 'click 1' + (i % 10) });
    console.log(`     search over 200 items: ${((Date.now() - t1) / 100).toFixed(2)} ms a query`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  console.log(failed ? failed + ' failed' : 'all passed');
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); fs.rmSync(dir, { recursive: true, force: true }); process.exit(1); });
