'use strict';
// 0.15.5 (N1, N4, N6, N7): FFmpeg arguments for stabilise, LUT, reverse, pitch and EQ, and the .cube check.
const P = require('../src/engines/clip-process.cjs'), assert = require('assert');
const base = { input: 'in.mp4', output: 'out.mp4', start: 1, end: 4, hasAudio: true, width: 1080, height: 1920 };
const vf = a => a[a.indexOf('-vf') + 1], af = a => a[a.indexOf('-af') + 1];
assert.match(vf(P.args({ ...base, op: 'stabilise', opts: { strength: 100 } })), /deshake=rx=64:ry=64.*scale=1080:1920/);
assert.match(vf(P.args({ ...base, op: 'stabilise', opts: { strength: 1 } })), /rx=16:/);
assert.match(vf(P.args({ ...base, op: 'lut', lutFile: 'C:\\x\\a.cube' })), /lut3d=file='C\\:\/x\/a.cube'/);
assert.throws(() => P.args({ ...base, op: 'lut' }), /LUT/);
assert.match(af(P.args({ ...base, op: 'pitch', opts: { semitones: 12 } })), /asetrate=96000,aresample=48000,atempo=0.50000/);
assert.throws(() => P.args({ ...base, op: 'pitch', opts: { semitones: 0 } }), /pitch/);
assert.throws(() => P.args({ ...base, op: 'reverse', end: 90 }), /60 seconds/);
assert.throws(() => P.args({ ...base, op: 'eq', opts: { preset: 'voice' }, hasAudio: false }), /no sound/);
const aud = P.args({ ...base, op: 'eq', opts: { preset: 'voice' }, audioOnly: true });
assert.ok(aud.includes('-vn') && !aud.includes('-c:v') && !aud.includes('-movflags'));
assert.throws(() => P.args({ ...base, op: 'stabilise', audioOnly: true }), /video clips/);
assert.throws(() => P.checkCube('LUT_3D_SIZE 2\n0 0 0\n'), /incomplete/);
assert.strictEqual(P.checkCube('TITLE "x"\nLUT_3D_SIZE 2\n' + Array(8).fill('0.1 0.2 0.3').join('\n')), 2);
console.log('clip-process: all passed');
