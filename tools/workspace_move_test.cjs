'use strict';
// 0.15.5 (S3): moving the working folder copies every file, rewrites media paths inside it, and refuses bad targets.
const WM = require('../src/engines/workspace-move.cjs'), fs = require('fs'), os = require('os'), path = require('path'), assert = require('assert');
(async () => {
  const T = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'vcmove-'))), from = path.join(T, 'ws');
  try {
    fs.mkdirSync(path.join(from, 'recordings'), { recursive: true });
    fs.writeFileSync(path.join(from, 'projects.json'), '{"projects":[]}');
    fs.writeFileSync(path.join(from, 'recordings', 'r.webm'), Buffer.alloc(5000, 1));
    fs.writeFileSync(path.join(from, 'media.json'), JSON.stringify({ a: { path: path.join(from, 'recordings', 'r.webm') }, b: { path: '/elsewhere/x.mp4', previewPath: path.join(from, 'p.png') } }));
    await assert.rejects(WM.move(from, path.join(from, 'inner')), /outside/);
    fs.mkdirSync(path.join(T, 'full')); fs.writeFileSync(path.join(T, 'full', 'x'), 'x');
    await assert.rejects(WM.move(from, path.join(T, 'full')), /not empty/);
    const r = await WM.move(from, path.join(T, 'new'));
    assert.strictEqual(r.files, 3);
    const reg = JSON.parse(fs.readFileSync(path.join(T, 'new', 'media.json'), 'utf8'));
    assert.strictEqual(reg.a.path, path.join(T, 'new', 'recordings', 'r.webm'));
    assert.strictEqual(reg.b.path, '/elsewhere/x.mp4'); assert.strictEqual(reg.b.previewPath, path.join(T, 'new', 'p.png'));
    assert.ok(fs.existsSync(path.join(from, 'projects.json')), 'the old folder is kept');
    await WM.writePointer(T, path.join(T, 'new')); assert.strictEqual(await WM.readPointer(T), path.join(T, 'new'));
    await WM.writePointer(T, null); assert.strictEqual(await WM.readPointer(T), null);
    console.log('workspace-move: all passed');
  } finally { fs.rmSync(T, { recursive: true, force: true }); }
})().catch(e => { console.error(e); process.exit(1); });
