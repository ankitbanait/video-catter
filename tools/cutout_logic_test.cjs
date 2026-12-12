'use strict';
// 0.15.5 (W3): the cut-out's frame reuse and graphics-chip fall-back, with a stand-in model (real FFmpeg and sharp).
// Run with VENDOR=<folder holding node_modules with ffmpeg-static and sharp>.
const path = require('path'), fs = require('fs'), os = require('os'), Module = require('module'), { spawnSync } = require('child_process'), assert = require('assert');
const vendor = process.env.VENDOR || path.join(__dirname, '..', 'vendor', 'node_modules');
Module.globalPaths.push(vendor); process.env.NODE_PATH = vendor; Module._initPaths();
let mode = 'same';
const fakeSession = kind => ({ inputNames: ['in'], outputNames: ['out'], run: async feed => {
  const t = feed.in, n = t.dims[2] * t.dims[3], d = new Float32Array(n);
  if (kind === 'dml' && mode === 'fail') throw Error('device removed');
  for (let i = 0; i < n; i++) d[i] = (i % t.dims[3]) < t.dims[3] / 2 ? 1 : 0;   // left half is the "person"
  if (kind === 'dml' && mode === 'differ') d.fill(0.5);
  return { out: { data: d } }; } });
const ort = { Tensor: function (type, data, dims) { this.data = data; this.dims = dims; }, InferenceSession: { create: async (m, o) => {
  const ep = o.executionProviders[0]; if (ep === 'dml' && mode === 'nodml') throw Error('no dml'); return fakeSession(ep); } } };
Module._cache[path.join(vendor, 'onnxruntime-node', 'index.js')] = { exports: ort };
const origResolve = Module._resolveFilename; Module._resolveFilename = function (r, ...a) { return r === 'onnxruntime-node' ? path.join(vendor, 'onnxruntime-node', 'index.js') : origResolve.call(this, r, ...a); };
const { cutOutModel } = require('../src/engines/cutout.cjs'), ffmpeg = require(path.join(vendor, 'ffmpeg-static'));
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cut-')), still = path.join(dir, 'still.mp4');
  try {
    assert.strictEqual(spawnSync(ffmpeg, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=0x336699:s=320x240:d=1:r=30', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', still]).status, 0);
    const go = async (m, gpu = true) => { mode = m; return cutOutModel({ model: 'x', ffmpeg, input: still, start: 0, end: 1, output: path.join(dir, m + '.webm'), gpu }); };
    let r = await go('same'); assert.strictEqual(r.provider, 'dml'); assert.ok(r.frames >= 29 && r.reused >= 20, JSON.stringify(r)); assert.ok(r.people === r.frames, 'reused frames keep the person count');
    r = await go('differ'); assert.strictEqual(r.provider, 'cpu (graphics chip differed)');
    r = await go('fail'); assert.strictEqual(r.provider, 'cpu (graphics chip failed)');
    r = await go('nodml'); assert.strictEqual(r.provider, 'cpu');
    r = await go('same', false); assert.strictEqual(r.provider, 'cpu');
    console.log('cutout logic: all passed');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
})().catch(e => { console.error(e); process.exit(1); });
