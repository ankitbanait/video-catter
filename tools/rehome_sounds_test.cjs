'use strict';
// Built-in sounds keep working after the app was moved or renamed (engines/workspace-move.cjs rehomeBuiltIn).
const assert = require('node:assert'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { rehomeBuiltIn } = require('../src/engines/workspace-move.cjs');
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vc-rehome-'));
  try {
    const src = path.join(dir, 'New.app/Contents/Resources/app.asar.unpacked/src'), old = path.join(dir, 'Old.app/Contents/Resources/app.asar.unpacked/src');
    fs.mkdirSync(path.join(src, 'sfx'), { recursive: true }); fs.writeFileSync(path.join(src, 'sfx/25.m4a'), '12345'); fs.writeFileSync(path.join(src, 'sfx/26.m4a'), '12345');
    fs.mkdirSync(path.join(old, 'sfx'), { recursive: true }); fs.writeFileSync(path.join(old, 'sfx/26.m4a'), '12345');
    const gone = path.join(old, 'sfx/25.m4a'), r = {
      a: { path: gone, previewPath: gone, size: 5 }, other: { path: gone, size: 9 }, still: { path: path.join(old, 'sfx/26.m4a'), size: 5 },
      mine: { path: '/nowhere/src/sfx/25.m4a', size: 5 }, up: { path: path.join(old, 'sfx/../../25.m4a'), size: 5 }, none: {} };
    assert.equal(await rehomeBuiltIn(r, src), 1);
    assert.equal(r.a.path, path.join(src, 'sfx/25.m4a')); assert.equal(r.a.previewPath, r.a.path);
    assert.equal(r.other.path, gone, 'another size is another sound'); assert.ok(r.still.path.startsWith(old), 'a file that is there is left alone');
    assert.equal(r.mine.path, '/nowhere/src/sfx/25.m4a', 'only sounds inside an app'); assert.equal(await rehomeBuiltIn(r, src), 0);
    console.log('rehome_sounds_test: all passed');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
})().catch(e => { console.error(e); process.exit(1); });
