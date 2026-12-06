'use strict';
// Round 4, Phase J: builds the Styles downloads (section 15) into dist-styles/, ready to attach to a GitHub Release:
//   dist-styles/styles-manifest.json                     the list the app reads (pinned versions, sizes, SHA-256)
//   dist-styles/<id>-<version>--<path with "/" as "__">  every file of every pack, flat (Release assets have no folders)
// Packs carry no programs: the subject lift tool (tools/lift.swift) is built into the app by tools/build.py.
// After publishing, put the new styles-manifest.json SHA-256 (printed below) into package.json "stylesFeedSha256".
// Run: node tools/build_styles.cjs            then upload everything in dist-styles/ to the release named in
// package.json "stylesFeed" (for example https://github.com/<you>/<repo>/releases/download/styles-1/styles-manifest.json).
const fs = require('node:fs'), fsp = require('node:fs/promises'), path = require('node:path'), os = require('node:os'), crypto = require('node:crypto');
const { describeFolder } = require('../src/styles/packs.cjs');
const ROOT = path.join(__dirname, '..'), SRC = path.join(ROOT, 'styles-src'), OUT = path.join(ROOT, 'dist-styles');

(async () => {
  await fsp.rm(OUT, { recursive: true, force: true }); await fsp.mkdir(OUT, { recursive: true });
  const styles = [];
  for (const id of (await fsp.readdir(SRC)).filter(n => !n.startsWith('.')).sort()) {
    const src = path.join(SRC, id), style = JSON.parse(await fsp.readFile(path.join(src, 'style.json'), 'utf8'));
    if (style.id !== id) throw Error(id + ': style.json id is ' + style.id);
    const stage = await fsp.mkdtemp(path.join(os.tmpdir(), 'vv-style-'));
    try {
      await fsp.cp(src, stage, { recursive: true, filter: f => !path.basename(f).startsWith('.') });
      const prefix = id + '-' + style.version + '--', files = await describeFolder(stage, prefix);
      for (const f of files) await fsp.copyFile(path.join(stage, f.path), path.join(OUT, f.url));
      styles.push({ id, name: style.name, version: style.version, size: files.reduce((a, f) => a + f.size, 0), files });
      console.log(id, style.version, files.length, 'files', Math.round(files.reduce((a, f) => a + f.size, 0) / 1024) + ' KB');
    } finally { await fsp.rm(stage, { recursive: true, force: true }); }
  }
  const manifestText = JSON.stringify({ format: 1, built: new Date().toISOString(), styles }, null, 1);
  await fsp.writeFile(path.join(OUT, 'styles-manifest.json'), manifestText);
  console.log('styles-manifest.json SHA-256 (add to package.json "stylesFeedSha256"): ' + crypto.createHash('sha256').update(manifestText).digest('hex'));
  console.log('wrote', path.relative(ROOT, OUT));
})().catch(e => { console.error(e.message); process.exit(1); });
