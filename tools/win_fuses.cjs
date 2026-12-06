'use strict';
// electron-builder afterPack hook (Windows): switch off the same Electron fuses as the Mac build (tools/build.py), so a
// program on the same computer cannot start Video Catter with NODE_OPTIONS or the --inspect switches to run its own code.
// RunAsNode stays on (the assistant bridge uses it, as on the Mac). The asar integrity fuses stay off here: on Windows they
// need electron-builder to embed the archive hash, and a wrong setting would stop the app from starting.
// Fuse order (FuseV1Options): 0 RunAsNode, 1 CookieEncryption, 2 NodeOptions env, 3 --inspect arguments, 4 asar integrity, 5 only app.asar.
const fs = require('node:fs'), path = require('node:path');
const SENTINEL = Buffer.from('dL7pKGdnNz796PbbjQWNKmHXBZaB9tsX'), OFF = { 2: '0', 3: '0' };

function setFuses(file, fuses) {
  const data = fs.readFileSync(file), at = data.indexOf(SENTINEL);
  if (at < 0 || data.indexOf(SENTINEL, at + 1) >= 0) throw Error('Electron fuse wire not found exactly once in ' + file);
  if (data[at + SENTINEL.length] !== 1) throw Error('unknown Electron fuse version in ' + file);
  const count = data[at + SENTINEL.length + 1], start = at + SENTINEL.length + 2;
  for (const [i, v] of Object.entries(fuses)) { const k = start + Number(i); if (Number(i) < count && (data[k] === 0x30 || data[k] === 0x31)) data[k] = v.charCodeAt(0); }
  fs.writeFileSync(file, data);
  return data.subarray(start, start + count).toString();
}

module.exports = async function afterPack(context) {
  if (context.electronPlatformName !== 'win32') return;
  const exe = path.join(context.appOutDir, context.packager.appInfo.productFilename + '.exe');
  console.log('  • fuses set: ' + setFuses(exe, OFF) + ' (' + path.basename(exe) + ')');
};
module.exports.setFuses = setFuses;
