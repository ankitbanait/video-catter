'use strict';
// 0.19 project files: safe names, " 2" / " 3" naming, atomic writes, one file per project that survives renames,
// and only files this app wrote are ever replaced or revealed.
const M = require('../src/engines/project-files.cjs'), PF = require('../src/engines/project-file.cjs'), fs = require('fs'), os = require('os'), path = require('path'), assert = require('assert');
(async () => {
  const T = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'vcfiles-')));
  try {
    // names
    assert.strictEqual(M.safeProjectName('My film'), 'My film');
    assert.strictEqual(M.safeProjectName('../../etc/passwd'), 'etc passwd');
    assert.strictEqual(M.safeProjectName('a/b\\c:d*?"<>|'), 'a b c d');
    assert.strictEqual(M.safeProjectName('  ..  '), 'Untitled video');
    assert.strictEqual(M.safeProjectName(null), 'Untitled video');
    assert.strictEqual(M.safeProjectName('CON'), '_CON');
    assert.strictEqual(M.safeProjectName('line\nbreak\u0000'), 'line break');
    assert.ok(M.safeProjectName('x'.repeat(300)).length <= 80);
    for (const n of ['..', '.', 'a/..', '\\\\server\\share', 'C:\\x']) assert.ok(!/[\\/:]/.test(M.safeProjectName(n)) && !/^\.+$/.test(M.safeProjectName(n)));
    // collision naming
    const taken = new Set(['Film.vcproj', 'Film 2.vcproj']);
    assert.strictEqual(await M.freeName('Film', n => taken.has(n)), 'Film 3.vcproj');
    assert.strictEqual(await M.freeName('Other', n => taken.has(n)), 'Other.vcproj');
    await assert.rejects(M.freeName('Film', () => true), /another name/);
    // atomic settings write
    const sf = path.join(T, 'project-files.json');
    await M.writeJsonAtomic(sf, { folder: '/x' }); assert.deepStrictEqual(JSON.parse(fs.readFileSync(sf, 'utf8')), { folder: '/x' });
    await assert.rejects(M.writeJsonAtomic(path.join(T, 'missing', 'a.json'), {}));
    assert.deepStrictEqual(fs.readdirSync(T).filter(f => /\.tmp$/.test(f)), [], 'no temp file is left behind');
    fs.unlinkSync(sf);
    // the store
    const def = path.join(T, 'Projects'), logs = [], S = M.createProjectFiles({ settingsFile: sf, defaultFolder: def, log: (k, d) => logs.push(d) });
    assert.deepStrictEqual(await S.folder(), { folder: def, isDefault: true });
    fs.writeFileSync(path.join(T, 'a.mp4'), 'video');
    const st = { assets: [{ id: 'A1' }], clips: [{ asset: 'A1' }] }, media = [{ id: 'A1', file: path.join(T, 'a.mp4'), name: 'a.mp4', kind: 'video' }];
    const [a, b] = await Promise.all([S.save({ id: 'p1', name: 'Film', state: st, media }), S.save({ id: 'p2', name: 'Film', state: st, media })]);
    assert.strictEqual(a.file, path.join(def, 'Film.vcproj')); assert.strictEqual(b.file, path.join(def, 'Film 2.vcproj'));
    // a rename keeps the file; the name inside it follows
    const a2 = await S.save({ id: 'p1', name: 'Renamed', state: { ...st, speed: 2 }, media });
    assert.strictEqual(a2.file, a.file);
    const head = (await PF.readHeader(a.file)).data;
    assert.strictEqual(head.name, 'Renamed'); assert.strictEqual(head.autosave, true); assert.strictEqual(head.projectId, 'p1'); assert.strictEqual(head.state.speed, 2);
    assert.strictEqual(head.media[0].original, path.join(T, 'a.mp4'), 'media is listed by where it is, not copied in');
    assert.deepStrictEqual(fs.readdirSync(def).sort(), ['Film 2.vcproj', 'Film.vcproj'], 'no temp or part files are left');
    // it opens through the same reader as a shared project file
    const r = await PF.read(a.file, path.join(T, 'out')); assert.strictEqual(r.autosave, true); assert.strictEqual(r.media[0].original, path.join(T, 'a.mp4')); assert.deepStrictEqual(r.state.clips, st.clips);
    // a new session finds the file again from the hint, but only for the project it belongs to
    const S2 = M.createProjectFiles({ settingsFile: sf, defaultFolder: def });
    assert.strictEqual((await S2.save({ id: 'p1', name: 'Renamed', state: st, media, file: a.file })).file, a.file);
    assert.strictEqual((await S2.save({ id: 'p9', name: 'Thief', state: st, media, file: b.file })).file, path.join(def, 'Thief.vcproj'), 'another project\'s file is not taken');
    // a hint that is not a file this app wrote is never written to
    const foreign = path.join(T, 'foreign.vcproj'); await PF.write(foreign, { name: 'Shared', state: st }, media, true); const before = fs.readFileSync(foreign);
    const other = path.join(T, 'notes.txt'); fs.writeFileSync(other, 'keep');
    for (const hint of [foreign, other, path.join(T, 'nope.vcproj'), 'relative.vcproj', '/etc/hosts']) {
      const x = await S2.save({ id: 'p3', name: 'Safe', state: st, media, file: hint }); assert.strictEqual(path.dirname(x.file), def);
    }
    assert.ok(fs.readFileSync(foreign).equals(before)); assert.strictEqual(fs.readFileSync(other, 'utf8'), 'keep');
    assert.strictEqual(await S2.written(foreign), null); assert.strictEqual(await S2.written(other), null); assert.strictEqual(await S2.written(a.file), a.file);
    // a link in the projects folder that points elsewhere is not followed to a foreign file
    const link = path.join(def, 'Link.vcproj'); try { fs.symlinkSync(foreign, link); assert.strictEqual(await S2.written(link), null); fs.unlinkSync(link); } catch (e) { if (e.code !== 'EPERM') throw e; }
    // a project deleted from the app and opened again from its file takes that file back
    const S3 = M.createProjectFiles({ settingsFile: sf, defaultFolder: def });
    assert.strictEqual(S3.opened(b.file, true), true); assert.strictEqual(S3.opened(foreign, false), false);
    assert.strictEqual((await S3.save({ id: 'pNew', name: 'Film', state: st, media, file: b.file })).file, b.file);
    assert.strictEqual((await PF.readHeader(b.file)).data.projectId, 'pNew');
    // changing the folder: new projects go there, existing files stay
    const dir2 = path.join(T, 'Elsewhere'); fs.mkdirSync(dir2);
    assert.deepStrictEqual(await S3.setFolder(dir2), { folder: dir2, isDefault: false });
    await assert.rejects(S3.setFolder(path.join(T, 'missing')), /not available/); await assert.rejects(S3.setFolder('relative'), /not available/); await assert.rejects(S3.setFolder(other), /not available/);
    assert.strictEqual((await S3.save({ id: 'p4', name: 'Later', state: st, media })).file, path.join(dir2, 'Later.vcproj'));
    assert.strictEqual((await S3.save({ id: 'pNew', name: 'Film', state: st, media })).file, b.file);
    assert.strictEqual((await M.createProjectFiles({ settingsFile: sf, defaultFolder: def }).folder()).folder, dir2, 'the folder is remembered');
    // bad input and failures reject (the caller shows a notice); nothing is thrown later
    await assert.rejects(S3.save({ id: '../x', name: 'a', state: st, media }), /Invalid/); await assert.rejects(S3.save({ id: 'p5', name: 'a', state: null, media }), /Invalid/);
    const blocked = path.join(T, 'blocked'); fs.writeFileSync(blocked, 'a file, not a folder');
    const S4 = M.createProjectFiles({ settingsFile: path.join(T, 's4.json'), defaultFolder: path.join(blocked, 'Projects'), log: (k, d) => logs.push(d) });
    await assert.rejects(S4.save({ id: 'p6', name: 'a', state: st, media })); assert.ok(logs.length, 'the failure is logged');
    assert.strictEqual((await S3.save({ id: 'p7', name: 'After', state: st, media })).file, path.join(dir2, 'After.vcproj'), 'a failure does not stop later saves');
    console.log('project-files: all passed');
  } finally { fs.rmSync(T, { recursive: true, force: true }); }
})().catch(e => { console.error(e); process.exit(1); });
