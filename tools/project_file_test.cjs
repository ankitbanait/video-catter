'use strict';
// 0.15.5 (P1): the shareable project file keeps media byte for byte, swaps ids, and refuses damaged files.
const PF = require('../src/engines/project-file.cjs'), fs = require('fs'), os = require('os'), path = require('path'), assert = require('assert');
(async () => {
  const T = fs.mkdtempSync(path.join(os.tmpdir(), 'vcproj-'));
  try {
    fs.writeFileSync(path.join(T, 'a.mp4'), Buffer.alloc(200000, 7));
    const st = { assets: [{ id: 'A1', url: 'visor://media/A1' }, { id: 'B2' }], clips: [{ asset: 'A1' }], music: { asset: 'B2' } };
    await PF.write(path.join(T, 'x.vcproj'), { name: 'Test', state: st }, [{ id: 'A1', file: path.join(T, 'a.mp4'), name: '../../a.mp4', kind: 'video' }, { id: 'B2', bundled: 'music/x.mp3', name: 'x.mp3', kind: 'audio' }], true);
    const r = await PF.read(path.join(T, 'x.vcproj'), path.join(T, 'out'));
    assert.strictEqual(path.dirname(r.media[0].file), path.join(T, 'out'), 'media stays in its folder');
    assert.ok(fs.readFileSync(r.media[0].file).equals(fs.readFileSync(path.join(T, 'a.mp4'))));
    assert.strictEqual(r.media[1].bundled, 'music/x.mp3');
    const m = PF.remap(r.state, new Map([['A1', 'N']]));
    assert.strictEqual(m.clips[0].asset, 'N'); assert.strictEqual(m.assets[0].url, 'visor://media/N'); assert.strictEqual(m.music.asset, 'B2');
    const b = fs.readFileSync(path.join(T, 'x.vcproj')); b[b.length - 3] ^= 255; fs.writeFileSync(path.join(T, 'y.vcproj'), b);
    await assert.rejects(PF.read(path.join(T, 'y.vcproj'), path.join(T, 'o2')), /damaged/);
    await assert.rejects(PF.read(path.join(T, 'a.mp4'), path.join(T, 'o3')), /not a Video Catter project/);
    assert.strictEqual(PF.safeName('con.txt'), 'media'); assert.ok(!/[\\/:]/.test(PF.safeName('a/b\\c:d.mp4')));
    console.log('project-file: all passed');
  } finally { fs.rmSync(T, { recursive: true, force: true }); }
})().catch(e => { console.error(e); process.exit(1); });
