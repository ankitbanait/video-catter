'use strict';
// Round 4, Phase J: builds the Styles downloads (section 15) into dist-styles/, ready to attach to a GitHub Release:
//   dist-styles/styles-manifest.json                     the list the app reads (pinned versions, sizes, SHA-256)
//   dist-styles/<id>-<version>--<path with "/" as "__">  every file of every pack, flat (Release assets have no folders)
// On a Mac with the command line tools, the pack's tools/lift.swift is compiled to bin/lift (arm64 + x86_64).
// Run: node tools/build_styles.cjs            then upload everything in dist-styles/ to the release named in
// package.json "stylesFeed" (for example https://github.com/<you>/<repo>/releases/download/styles-1/styles-manifest.json).
const fs = require('node:fs'), fsp = require('node:fs/promises'), path = require('node:path'), os = require('node:os'), { execFileSync } = require('node:child_process');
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
      const swift = path.join(stage, 'tools', 'lift.swift');
      if (fs.existsSync(swift) && process.platform === 'darwin' && !process.argv.includes('--no-lift')) {
        await fsp.mkdir(path.join(stage, 'bin'), { recursive: true });
        const parts = ['arm64', 'x86_64'].map(arch => { const o = path.join(stage, 'bin', 'lift-' + arch); execFileSync('xcrun', ['swiftc', '-O', '-target', arch + '-apple-macos14', swift, '-o', o], { stdio: 'inherit' }); return o; });
        execFileSync('lipo', ['-create', ...parts, '-output', path.join(stage, 'bin', 'lift')]);
        for (const p of parts) await fsp.unlink(p);
      }
      const prefix = id + '-' + style.version + '--', files = await describeFolder(stage, prefix);
      for (const f of files) await fsp.copyFile(path.join(stage, f.path), path.join(OUT, f.url));
      styles.push({ id, name: style.name, version: style.version, size: files.reduce((a, f) => a + f.size, 0), files });
      console.log(id, style.version, files.length, 'files', Math.round(files.reduce((a, f) => a + f.size, 0) / 1024) + ' KB');
    } finally { await fsp.rm(stage, { recursive: true, force: true }); }
  }
  await fsp.writeFile(path.join(OUT, 'styles-manifest.json'), JSON.stringify({ format: 1, built: new Date().toISOString(), styles }, null, 1));
  console.log('wrote', path.relative(ROOT, OUT));
})().catch(e => { console.error(e.message); process.exit(1); });
