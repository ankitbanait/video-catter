'use strict';
// 0.15.5: the single-file video tools (trim, convert, reframe, speed, rotate, fade, join...) encode with the graphics
// chip on Windows when export found one that works (NVIDIA, Intel Quick Sync or AMD). The same quality target as
// the processor encoder (about CRF 20). Any failure falls back to the processor encoder, so nothing gets worse.
// The Mac keeps libx264: it is fast enough there and its files are smaller.
const QUALITY = {
  h264_nvenc: ['-preset', 'p5', '-rc', 'vbr', '-cq', '21', '-b:v', '0'],
  h264_qsv: ['-preset', 'medium', '-global_quality', '22'],
  h264_amf: ['-quality', 'quality', '-rc', 'cqp', '-qp_i', '20', '-qp_p', '22'],
};
// Returns args with the libx264 block (-c:v libx264 [-preset x] -crf n [-pix_fmt yuv420p]) swapped for the chip's
// encoder, or the same array when there is nothing to swap. Two-pass bitrate encodes (no -crf) are left alone.
function swapArgs(args, name) {
  const i = args.findIndex((a, k) => a === '-c:v' && args[k + 1] === 'libx264');
  if (i < 0 || !QUALITY[name]) return args;
  let j = i + 2; const keep = [];
  let crf = false;
  while (j < args.length && ['-preset', '-crf', '-pix_fmt'].includes(args[j])) { if (args[j] === '-crf') crf = true; j += 2; }
  if (!crf) return args;
  return [...args.slice(0, i), '-c:v', name, ...QUALITY[name], '-pix_fmt', name === 'h264_qsv' ? 'nv12' : 'yuv420p', ...args.slice(j)];
}
// run: (args) => Promise. Tries the chip first, then the processor.
async function withHardware(ffmpeg, args, run, platform = process.platform) {
  if (platform !== 'win32') return run(args);
  let name = false;
  try { name = await require('./export.cjs').hardwareEncoder(ffmpeg); } catch { name = false; }
  const fast = name ? swapArgs(args, name) : args;
  if (fast === args) return run(args);
  try { return await run(fast); } catch (e) { if (/cancel/i.test(String(e?.message || e))) throw e; return run(args); }
}
module.exports = { swapArgs, withHardware, QUALITY };
