const {ffTime:ffTimeV155}=require('./fftime.cjs');
// Round 4, Phase G (section 7): the new Create tools. Video and audio run on the bundled ffmpeg, images on sharp.
// Each tool gets the same context as the older tools (engines/tools.cjs): files, options, ffmpeg, a save dialog that
// writes into a staging folder, progress and cancel. Everything runs on this Mac.
const fs = require('fs/promises');
const path = require('path');
const sharp = require('sharp');

const num = (v, d = 0) => { const n = parseFloat(v); return Number.isFinite(n) ? n : d; };
// Option labels use the typographic minus (−); numbers read from them need the ASCII one.
const lab = v => String(v ?? '').replace(/\u2212/g, '-');
const base = a => path.basename(a.name, path.extname(a.name));
const ext = a => path.extname(a.name).slice(1).toLowerCase();
const even = n => Math.max(2, Math.round(n / 2) * 2);

// Which kinds of file each tool takes (the same names the file list uses).
const KINDS = {
  reframe: ['video'], speed: ['video', 'audio'], mute: ['video'], rotate: ['video'], joinvideo: ['video'], tosize: ['video'],
  contact: ['video'], greenscreen: ['video'], silence: ['video', 'audio'], fade: ['video', 'audio'], loudness: ['video', 'audio'],
  thumbnail: ['video', 'image'], socialsize: ['image'], exif: ['image'], irotate: ['image'], aconvert: ['audio', 'video'],
  avolume: ['audio', 'video'], ajoin: ['audio', 'video']
};
// Tools that make one file from several (the rest make one file per input).
const COMBINE = ['joinvideo', 'ajoin'];

const has = id => Object.prototype.hasOwnProperty.call(KINDS, id);

// ffmpeg with progress: reads "time=" from its log and reports it against the expected length.
function ff(ctx, args, seconds, label) {
  let log = '';
  // 0.15.5: the graphics chip encodes on Windows when there is one (see h264-v155.cjs)
  return require('./h264-v155.cjs').withHardware(ctx.ffmpeg, args, a => ctx.run(ctx.ffmpeg, ['-hide_banner', '-y', ...a], null, null, d => {
    const s = String(d); log = (log + s).slice(-200000);
    const m = s.match(/time=(\d+):(\d+):(\d+(?:\.\d+)?)/g);
    if (m && seconds > 0) { const [h, mi, se] = m[m.length - 1].slice(5).split(':').map(Number); ctx.progress(Math.min(99, (h * 3600 + mi * 60 + se) / seconds * 100), label); }
  })).then(() => log);
}
// The same, when the log itself is the result (silence detection, loudness measurement).
function analyse(ctx, args, seconds, label) {
  let log = '';
  return ctx.run(ctx.ffmpeg, ['-hide_banner', ...args, '-f', 'null', '-'], null, null, d => {
    const s = String(d); log += s;
    const m = s.match(/time=(\d+):(\d+):(\d+(?:\.\d+)?)/);
    if (m && seconds > 0) ctx.progress(Math.min(99, (+m[1] * 3600 + +m[2] * 60 + +m[3]) / seconds * 100), label);
  }).then(() => log);
}

const H264 = ['-c:v', 'libx264', '-preset', 'fast', '-crf', '20', '-pix_fmt', 'yuv420p', '-movflags', '+faststart'];
const AAC = ['-c:a', 'aac', '-b:a', '192k'];
// atempo accepts 0.5-2.0, so other speeds are a chain of steps.
function tempo(f) { const out = []; let r = f; while (r > 2) { out.push('atempo=2'); r /= 2; } while (r < 0.5) { out.push('atempo=0.5'); r /= 0.5; } out.push('atempo=' + r.toFixed(4)); return out.join(','); }
// Audio output that matches the input where it can.
function audioOut(a, chosen) {
  const want = (chosen || '').toLowerCase();
  const f = ['mp3', 'wav', 'm4a', 'flac', 'ogg'].includes(want) ? want : a.kind === 'audio' && ['mp3', 'wav', 'flac'].includes(ext(a)) ? ext(a) : 'm4a';
  const codec = { mp3: ['-c:a', 'libmp3lame', '-b:a', '256k'], wav: ['-c:a', 'pcm_s16le'], m4a: ['-c:a', 'aac', '-b:a', '256k'], flac: ['-c:a', 'flac'], ogg: ['-c:a', 'libvorbis', '-q:a', '6'] }[f];
  return { f, codec };
}
function needAudio(a) { if (!a.hasAudio && a.kind !== 'audio') throw Error('“' + a.name + '” has no sound.'); }

// 0.16.1 (F5): no-re-encode fast paths. A trim that starts on a keyframe, a mute, and a join of files in one format
// copy the coded picture and sound as they are: seconds instead of minutes, and no quality loss. Anything else, or a
// copy that fails, goes through the encoder as before.
const cancelled = e => /cancel/i.test(String(e?.message || e));
// ffmpeg's report on a file (probe.cjs parse), plus each stream's own line, so formats can be compared exactly.
async function mediaInfo(ctx, file) {
  let text = '';
  try { await ctx.run(ctx.ffmpeg, ['-hide_banner', '-nostdin', '-i', file], null, null, d => { text += d; }); }
  catch (e) { if (cancelled(e)) throw e; }
  const info = require('./probe.cjs').parse(text);
  for (const m of text.matchAll(/^\s*Stream #\d+:(\d+)[^:\n]*:\s*(?:Video|Audio):\s*(.*)$/gm)) { const s = info.streams.find(x => x.index === +m[1]); if (s) s.line = m[2].trim(); }
  return info;
}
const mainVideo = info => info.streams.find(s => s.codec_type === 'video' && !s.disposition?.attached_pic);
const firstAudio = info => info.streams.find(s => s.codec_type === 'audio');
const fpsOf = v => { const [n, d] = String(v?.avg_frame_rate || '30/1').split('/').map(Number); return n > 0 && d > 0 ? n / d : 30; };
// Codecs each container takes as they are; other sound is encoded (quick), other picture means no copy.
const COPY_VIDEO = { mp4: ['h264', 'hevc'], mov: ['h264', 'hevc', 'prores'], webm: ['vp8', 'vp9', 'av1'] };
const COPY_AUDIO = { mp4: ['aac', 'mp3'], mov: ['aac', 'mp3', 'alac', 'pcm_s16le', 'pcm_s24le'], webm: ['opus', 'vorbis'] };
// HEVC needs the hvc1 tag in MP4/MOV, or Apple players refuse it.
const tagFor = (v, f) => v.codec_name === 'hevc' && f !== 'webm' ? ['-tag:v', 'hvc1'] : [];
// The first keyframe from half a frame before `start` to one frame after it (seconds from the file start), or null.
// Decodes only keyframes in a short window, so it takes well under a second.
async function keyframeNear(ctx, file, v, start) {
  const f = 1 / fpsOf(v), pad = Math.max(1, 2 * f), from = Math.max(0, Math.floor((start - pad) * 1e6) / 1e6);
  let text = '';
  await ctx.run(ctx.ffmpeg, ['-hide_banner', '-nostdin', '-nostats', '-skip_frame', 'nokey', '-ss', ffTimeV155(from), '-t', ffTimeV155(start - from + pad), '-i', file, '-map', '0:' + v.index, '-an', '-sn', '-dn', '-vf', 'showinfo', '-f', 'null', '-'], null, null, d => { text += d; });
  const tb = /config in time_base:\s*(\d+)\/(\d+)/.exec(text); if (!tb) return null;
  for (const m of text.matchAll(/\bn:\s*\d+\s+pts:\s*(-?\d+)\s[^\n]*?iskey:(\d)/g)) {
    const t = from + m[1] * tb[1] / tb[2];
    if (m[2] === '1' && t >= start - f / 2 - 1e-6) return t < start + f - 1e-6 ? t : null;
  }
  return null;
}
// The video packets a copy from `at` would write, in decode order, in seconds from the copy's start (ffmpeg's framecrc
// listing, the same on FFmpeg 6 and 9).
async function packets(ctx, file, v, at, seconds) {
  const out = String(await ctx.run(ctx.ffmpeg, ['-hide_banner', '-nostdin', '-v', 'error', '-ss', ffTimeV155(at), '-i', file, '-t', ffTimeV155(seconds), '-map', '0:' + v.index, '-c:v', 'copy', '-f', 'framecrc', '-']));
  const tb = /#tb 0:\s*(\d+)\/(\d+)/.exec(out); if (!tb) return [];
  const s = tb[1] / tb[2], list = [];
  for (const m of out.matchAll(/^0,\s*(-?\d+),\s*(-?\d+),\s*(\d+),/gm)) list.push({ pts: m[2] * s, dur: m[3] * s });
  return list;
}
// With B-frames, packets are stored out of display order, so a copy cut by time can leave out a frame or carry on past
// the end. This picks the packet count whose frames are exactly the first ones shown and end nearest `length`.
function cleanEnd(list, length) {
  if (!list.length) return null;
  const p0 = list[0].pts, shown = list.filter(p => p.pts >= p0 - 1e-6).map(p => p.pts).sort((x, y) => x - y);
  let best = null, n = 0, last = null;
  list.forEach((p, k) => {
    if (p.pts < p0 - 1e-6) return; n++; if (!last || p.pts > last.pts) last = p;
    if (last.pts !== shown[n - 1]) return;
    const end = last.pts - p0 + (last.dur || 0), gap = Math.abs(end - length);
    if (!best || gap < best.gap) best = { frames: k + 1, end, gap };
  });
  return best;
}
// Trim by copying, when the start is on a keyframe and the container takes the codecs. Writes dest and returns true;
// returns false (and leaves no file) when the trim needs the encoder.
async function trimCopy(ctx, a, start, end, format, dest) {
  try {
    const info = await mediaInfo(ctx, a.path), v = mainVideo(info), au = firstAudio(info);
    if (!v || !(COPY_VIDEO[format] || []).includes(v.codec_name)) return false;
    const f = 1 / fpsOf(v), at = await keyframeNear(ctx, a.path, v, start); if (at == null) return false;
    // Cutting the end too: the copy must stop on a whole frame within one frame of the end asked for.
    let stop = []; const total = +info.format.duration || +a.duration || Infinity;
    if (end < total - f / 2) {
      const cut = cleanEnd(await packets(ctx, a.path, v, at, end - at + 2), end - at);
      if (!cut || cut.gap > f + 1e-6) return false;
      stop = ['-frames:v', String(cut.frames), '-t', ffTimeV155(cut.end)];
    }
    const sound = !au ? [] : ['-map', '0:' + au.index, '-c:a', COPY_AUDIO[format].includes(au.codec_name) ? 'copy' : format === 'webm' ? 'libopus' : 'aac'];
    // -ss before -i lands on the keyframe itself; MP4 and MOV keep their edit list (as every FFmpeg MP4 does), so the
    // picture and sound start at 0 and in step.
    await ctx.run(ctx.ffmpeg, ['-hide_banner', '-y', '-ss', ffTimeV155(at), '-i', a.path, '-map', '0:' + v.index, '-c:v', 'copy', ...tagFor(v, format), ...sound, ...stop, ...(format === 'webm' ? ['-avoid_negative_ts', 'make_zero'] : ['-movflags', '+faststart']), dest]);
    if (!(await fs.stat(dest).then(s => s.size > 0, () => false))) throw Error('empty');
    return true;
  } catch (e) { if (cancelled(e)) throw e; await fs.rm(dest, { force: true }); return false; }
}
// A format fingerprint of a stream: its ffmpeg line without bitrate, average frame rate and flags, plus its rotation.
const formatOf = s => !s ? '' : String(s.line || '').replace(/,\s*[\d.]+ kb\/s/g, '').replace(/,\s*start -?[\d.]+/g, '').replace(/,\s*[\d.]+k? fps/g, '').replace(/(\s*\([a-z ]+\))+\s*$/, '').trim() + ' rot ' + (s.side_data_list?.[0]?.rotation ?? s.tags?.rotate ?? 0);
// The video's codec setup (avcC/hvcC: its SPS and PPS). Joined files must match it byte for byte to share one header.
async function videoSetup(ctx, file, v) {
  const out = String(await ctx.run(ctx.ffmpeg, ['-hide_banner', '-nostdin', '-v', 'error', '-i', file, '-map', '0:' + v.index, '-c:v', 'copy', '-frames:v', '1', '-f', 'framecrc', '-']));
  return (/#extradata 0:\s*(\d+),\s*(0x[0-9a-f]+)/.exec(out) || [])[0] || null;
}
// Join by copying (concat demuxer) when every file has the same picture and sound format. Returns false otherwise.
async function joinCopy(ctx, assets, dest, total, label) {
  if (!/\.(mp4|mov|m4v)$/i.test(dest) || assets.some(a => /[\r\n]/.test(a.path))) return false;
  const format = /\.mov$/i.test(dest) ? 'mov' : 'mp4', infos = [];
  for (const a of assets) infos.push(await mediaInfo(ctx, a.path));
  const vs = infos.map(mainVideo), as = infos.map(firstAudio), v0 = vs[0], a0 = as[0], fps = fpsOf(v0);
  if (vs.some(v => !v || !['h264', 'hevc'].includes(v.codec_name) || v.index !== v0.index || formatOf(v) !== formatOf(v0) || Math.abs(fpsOf(v) - fps) > fps * 0.01)) return false;
  if (as.some(x => !!x !== !!a0 || (x && (x.index !== a0.index || formatOf(x) !== formatOf(a0)))) || (a0 && !COPY_AUDIO[format].includes(a0.codec_name))) return false;
  const setups = []; for (const [i, a] of assets.entries()) setups.push(await videoSetup(ctx, a.path, vs[i]));
  if (!setups[0] || setups.some(x => x !== setups[0])) return false;
  // The list file sits in the staging folder. ffmpeg concat quoting: inside '...' everything is literal, and a ' is
  // written as '\''.
  const list = path.join(path.dirname(dest), 'join-list.txt');
  await fs.writeFile(list, 'ffconcat version 1.0\n' + assets.map(a => "file '" + a.path.replace(/'/g, "'\\''") + "'\n").join(''));
  try {
    await ff(ctx, ['-f', 'concat', '-safe', '0', '-i', list, '-map', '0:' + v0.index, ...(a0 ? ['-map', '0:' + a0.index] : []), '-c', 'copy', ...tagFor(v0, format), '-movflags', '+faststart', dest], total, label);
    return true;
  } catch (e) { if (cancelled(e)) throw e; await fs.rm(dest, { force: true }); return false; }
  finally { await fs.rm(list, { force: true }); }
}

// Output sizes for Reels, posts and thumbnails.
const RATIOS = { '9:16': [1080, 1920], '1:1': [1080, 1080], '4:5': [1080, 1350], '16:9': [1920, 1080] };
const SOCIAL = {
  'Instagram post 1080 × 1080': [1080, 1080], 'Instagram portrait 1080 × 1350': [1080, 1350], 'Story or Reel cover 1080 × 1920': [1080, 1920],
  'YouTube thumbnail 1280 × 720': [1280, 720], 'YouTube banner 2560 × 1440': [2560, 1440], 'X post 1600 × 900': [1600, 900], 'X header 1500 × 500': [1500, 500],
  'LinkedIn post 1200 × 627': [1200, 627], 'LinkedIn banner 1584 × 396': [1584, 396], 'Facebook cover 1640 × 624': [1640, 624], 'Pinterest pin 1000 × 1500': [1000, 1500]
};

// A photo's camera, date and place, read from its EXIF block (TIFF layout), so the tool can say what it removed.
function exifSummary(buf) {
  if (!buf || buf.length < 14) return {};
  let o = buf.indexOf('Exif\0\0') === 0 ? 6 : 0; const le = buf.toString('latin1', o, o + 2) === 'II';
  const u16 = p => le ? buf.readUInt16LE(p) : buf.readUInt16BE(p), u32 = p => le ? buf.readUInt32LE(p) : buf.readUInt32BE(p);
  const out = {}, str = (p, n) => buf.toString('latin1', p, p + n).replace(/\0.*$/s, '').trim();
  const ifd = (start, tags) => { if (start + 2 > buf.length) return; const n = u16(start); for (let i = 0; i < n; i++) { const e = start + 2 + i * 12; if (e + 12 > buf.length) return; const tag = u16(e), type = u16(e + 2), count = u32(e + 4), val = count > 4 || type === 5 ? o + u32(e + 8) : e + 8; tags(tag, type, count, val); } };
  try {
    ifd(o + u32(o + 4), (tag, type, count, val) => {
      if (tag === 0x010f) out.make = str(val, count); if (tag === 0x0110) out.model = str(val, count); if (tag === 0x0132) out.date = str(val, count);
      if (tag === 0x8825) out.gps = true;
      if (tag === 0x8769) ifd(o + u32(val), (t, ty, c, v) => { if (t === 0x9003) out.date = str(v, c); });
    });
  } catch { /* a damaged block: report what was read */ }
  return out;
}

async function run(ctx) {
  const { id, assets, opts = {} } = ctx;
  if (!assets.length) throw Error('Choose a file first.');
  const allowed = KINDS[id], wrong = assets.filter(a => !allowed.includes(a.kind));
  if (wrong.length) throw Error((wrong.length === 1 ? '“' + wrong[0].name + '” isn’t' : wrong.length + ' files aren’t') + ' ' + ({ video: 'a video', image: 'an image', audio: 'a sound or video file' }[allowed[0]]) + '. Remove ' + (wrong.length === 1 ? 'it' : 'them') + ' and try again.');
  if (COMBINE.includes(id)) return combine(ctx);
  const paths = []; let note = '';
  for (let i = 0; i < assets.length; i++) {
    if (ctx.cancelled?.()) throw Error('Processing cancelled.');
    const a = assets[i], label = (assets.length > 1 ? (i + 1) + ' of ' + assets.length + ': ' : '') + a.name, D = a.duration || 1;
    ctx.progress(i / assets.length * 100, 'Processing ' + label);
    const r = await one(ctx, a, opts, D, label);
    if (!r) return paths.length ? { paths } : null;
    paths.push(r.path); if (r.note) note += (note ? ' ' : '') + r.note;
  }
  return { paths, ...(note ? { note } : {}) };
}

async function one(ctx, a, opts, D, label) {
  const save = async name => ctx.saveDialog(name);
  switch (ctx.id) {
    case 'reframe': {
      const ratio = Object.keys(RATIOS).find(k => String(opts['v-ratio'] || '9:16').startsWith(k)) || '9:16';
      let [W, H] = RATIOS[ratio]; if (String(opts['v-res']).startsWith('720')) { const s = 720 / Math.min(W, H); W = even(W * s); H = even(H * s); }
      const fill = opts['v-fill'] || 'Blurred background';
      const vf = fill.startsWith('Crop') ? `scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},setsar=1,format=yuv420p`
        : fill.startsWith('Black') ? `scale=${W}:${H}:force_original_aspect_ratio=decrease,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2:black,setsar=1,format=yuv420p`
        : `split[a][b];[a]scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},boxblur=24:2,eq=brightness=-0.06[bg];[b]scale=${W}:${H}:force_original_aspect_ratio=decrease[fg];[bg][fg]overlay=(W-w)/2:(H-h)/2,setsar=1,format=yuv420p`;
      const dest = await save(base(a) + '-' + ratio.replace(':', 'x') + '.mp4'); if (!dest) return null;
      await ff(ctx, ['-i', a.path, '-filter_complex', '[0:v]' + vf + '[v]', '-map', '[v]', '-map', '0:a:0?', ...H264, ...AAC, dest], D, 'Reframing ' + label);
      return { path: dest };
    }
    case 'speed': {
      const f = Math.max(0.25, Math.min(4, num(String(opts['v-speed'] || '2').replace('×', ''), 2)));
      if (a.kind === 'audio') { const o = audioOut(a); const dest = await save(base(a) + '-' + f + 'x.' + o.f); if (!dest) return null; await ff(ctx, ['-i', a.path, '-vn', '-af', tempo(f), ...o.codec, dest], D / f, 'Changing speed of ' + label); return { path: dest }; }
      const dest = await save(base(a) + '-' + f + 'x.mp4'); if (!dest) return null;
      const keep = opts['v-sound'] !== false && a.hasAudio;
      await ff(ctx, ['-i', a.path, '-filter_complex', `[0:v]setpts=PTS/${f}[v]` + (keep ? `;[0:a:0]${tempo(f)}[a]` : ''), '-map', '[v]', ...(keep ? ['-map', '[a]', ...AAC] : ['-an']), ...H264, dest], D / f, 'Changing speed of ' + label);
      return { path: dest };
    }
    case 'mute': {
      const dest = await save(base(a) + '-no-sound.' + (['mov', 'mp4', 'm4v'].includes(ext(a)) ? ext(a) : 'mp4')); if (!dest) return null;
      // The picture is copied as it is, so this is quick and loses no quality.
      // 0.16.1 (F5): the main picture (not a cover image), HEVC tagged hvc1 for Apple players, index at the front.
      const v = mainVideo(await mediaInfo(ctx, a.path)), out = path.extname(dest).slice(1).toLowerCase();
      await ff(ctx, ['-i', a.path, '-map', v ? '0:' + v.index : '0:v:0', '-c:v', 'copy', ...(v ? tagFor(v, out) : []), '-an', '-movflags', '+faststart', dest], D, 'Removing sound from ' + label)
        .catch(e => { if (cancelled(e)) throw e; return ff(ctx, ['-i', a.path, '-map', '0:v:0', ...H264, '-an', dest], D, 'Removing sound from ' + label); });
      return { path: dest };
    }
    case 'rotate': {
      const o = opts['v-option'] || 'Rotate right 90°';
      const vf = o.startsWith('Rotate right') ? 'transpose=1' : o.startsWith('Rotate left') ? 'transpose=2' : o.startsWith('Rotate 180') ? 'transpose=1,transpose=1' : o.includes('left-right') ? 'hflip' : 'vflip';
      const dest = await save(base(a) + '-' + (vf.includes('flip') ? 'flipped' : 'rotated') + '.mp4'); if (!dest) return null;
      await ff(ctx, ['-i', a.path, '-map', '0:v:0', '-map', '0:a:0?', '-vf', vf + ',format=yuv420p', ...H264, '-c:a', 'copy', dest], D, 'Turning ' + label)
        .catch(() => ff(ctx, ['-i', a.path, '-map', '0:v:0', '-map', '0:a:0?', '-vf', vf + ',format=yuv420p', ...H264, ...AAC, dest], D, 'Turning ' + label));
      return { path: dest };
    }
    case 'tosize': {
      const mb = num(String(opts['v-target'] || '25').match(/\d+/)?.[0], 25), audio = a.hasAudio ? 96 : 0;
      const kbps = Math.floor(mb * 8 * 1024 * 0.94 / D) - audio;
      if (kbps < 120) throw Error('This video is too long to fit in ' + mb + ' MB at a watchable quality (it would need under 120 kbps). Choose a larger size or trim it first.');
      if (a.size && a.size <= mb * 1048576) {
        const dest = await save(base(a) + '-' + mb + 'MB.mp4'); if (!dest) return null;
        await ff(ctx, ['-i', a.path, '-map', '0:v:0', '-map', '0:a:0?', '-c', 'copy', '-movflags', '+faststart', dest], D, 'Copying ' + label).catch(() => ff(ctx, ['-i', a.path, ...H264, ...AAC, dest], D, 'Copying ' + label));
        return { path: dest, note: '“' + a.name + '” was already under ' + mb + ' MB, so it was copied as it is.' };
      }
      const h = kbps < 500 ? 480 : kbps < 1400 ? 720 : kbps < 4000 ? 1080 : 0;
      const dest = await save(base(a) + '-' + mb + 'MB.mp4'); if (!dest) return null;
      const log = path.join(path.dirname(dest), 'pass'), vf = (h ? `scale=-2:'trunc(min(ih\\,${h})/2)*2',` : '') + 'format=yuv420p';
      const common = ['-map', '0:v:0', '-vf', vf, '-c:v', 'libx264', '-preset', 'medium', '-b:v', kbps + 'k', '-maxrate', Math.round(kbps * 1.5) + 'k', '-bufsize', kbps * 2 + 'k', '-passlogfile', log];
      await ff(ctx, ['-i', a.path, ...common, '-pass', '1', '-an', '-f', 'mp4', process.platform === 'win32' ? 'NUL' : '/dev/null'], D * 2, 'Measuring ' + label);
      await ff(ctx, ['-i', a.path, ...common, '-pass', '2', '-map', '0:a:0?', '-c:a', 'aac', '-b:a', audio + 'k', '-movflags', '+faststart', dest], D * 2, 'Compressing ' + label);
      for (const f of await fs.readdir(path.dirname(dest))) if (f.startsWith('pass')) await fs.rm(path.join(path.dirname(dest), f), { force: true });
      const got = (await fs.stat(dest)).size;
      return { path: dest, note: '“' + base(a) + '” is now ' + (got / 1048576).toFixed(1) + ' MB' + (got > mb * 1048576 ? ', a little over the target; try the next size down.' : '.') };
    }
    case 'contact': {
      const [c, r] = String(opts['v-grid'] || '4 × 4').split('×').map(x => parseInt(x)), n = c * r, f = String(opts['v-option'] || 'JPG').toLowerCase() === 'png' ? 'png' : 'jpg';
      const dest = await save(base(a) + '-contact-sheet.' + f); if (!dest) return null;
      // One frame from the middle of each of n equal parts, so the first and last frames (often black) are skipped.
      await ff(ctx, ['-i', a.path, '-vf', `fps=${(n / D).toFixed(6)}:start_time=${(D / n / 2).toFixed(3)},scale=480:-2,tile=${c}x${r}:padding=6:margin=6:color=0x141415`, '-frames:v', '1', ...(f === 'jpg' ? ['-q:v', '3'] : []), dest], D, 'Making the contact sheet');
      return { path: dest };
    }
    case 'greenscreen': {
      const key = String(opts['v-key'] || 'Green').startsWith('Blue') ? '0x0000FF' : '0x00FF00', sim = (0.1 + num(opts['v-strength'], 30) / 100 * 0.3).toFixed(3);
      const out = opts['v-out'] || 'Transparent video (MOV)';
      const keyf = `chromakey=${key}:${sim}:0.08,despill=type=${key === '0x00FF00' ? 'green' : 'blue'}`;
      if (out.includes('MOV')) { const dest = await save(base(a) + '-no-background.mov'); if (!dest) return null; await ff(ctx, ['-i', a.path, '-map', '0:v:0', '-map', '0:a:0?', '-vf', keyf + ',format=yuva444p10le', '-c:v', 'prores_ks', '-profile:v', '4444', ...AAC, dest], D, 'Removing the background from ' + label); return { path: dest }; }
      if (out.includes('WebM')) { const dest = await save(base(a) + '-no-background.webm'); if (!dest) return null; await ff(ctx, ['-i', a.path, '-map', '0:v:0', '-map', '0:a:0?', '-vf', keyf + ',format=yuva420p', '-c:v', 'libvpx-vp9', '-crf', '30', '-b:v', '0', '-auto-alt-ref', '0', '-row-mt', '1', '-deadline', 'good', '-cpu-used', '4', '-c:a', 'libopus', dest], D, 'Removing the background from ' + label); return { path: dest }; }
      const dest = await save(base(a) + '-black-background.mp4'); if (!dest) return null;
      await ff(ctx, ['-i', a.path, '-filter_complex', `[0:v]${keyf}[k];color=black:s=${even(a.width || 1920)}x${even(a.height || 1080)}[b];[b][k]scale2ref[b2][k2];[b2][k2]overlay=shortest=1,format=yuv420p[v]`, '-map', '[v]', '-map', '0:a:0?', ...H264, ...AAC, dest], D, 'Removing the background from ' + label);
      return { path: dest };
    }
    case 'silence': {
      needAudio(a);
      const db = num(lab(opts['v-threshold'] || '-35').match(/-\d+/)?.[0], -35), min = num(String(opts['v-min'] || '0.7').match(/\d+(\.\d+)?/)?.[0], 0.7), pad = 0.12;
      const log = await analyse(ctx, ['-i', a.path, '-vn', '-af', `silencedetect=n=${db}dB:d=${min}`], D, 'Finding pauses in ' + label);
      const gaps = []; let st = null;
      for (const m of log.matchAll(/silence_(start|end): (-?\d+(?:\.\d+)?)/g)) { if (m[1] === 'start') st = Math.max(0, +m[2]); else if (st != null) { gaps.push([st, +m[2]]); st = null; } }
      if (st != null) gaps.push([st, D]);
      const cut = gaps.map(([s, e]) => [s + (s > 0 ? pad : 0), e - (e < D ? pad : 0)]).filter(([s, e]) => e - s > 0.05);
      if (!cut.length) throw Error('No pauses longer than ' + min + ' s were found in “' + a.name + '”. Try “Noisy room” or a shorter pause length.');
      const keep = []; let t = 0; for (const [s, e] of cut) { if (s > t) keep.push([t, s]); t = e; } if (t < D) keep.push([t, D]);
      const expr = keep.map(([s, e]) => `between(t,${s.toFixed(3)},${e.toFixed(3)})`).join('+'), removed = cut.reduce((n, [s, e]) => n + e - s, 0);
      const video = a.kind === 'video', o = audioOut(a), dest = await save(base(a) + '-no-pauses.' + (video ? 'mp4' : o.f)); if (!dest) return null;
      const script = path.join(path.dirname(dest), 'cuts.txt');
      await fs.writeFile(script, (video ? `[0:v]select='${expr}',setpts=N/FRAME_RATE/TB[v];` : '') + `[0:a:0]aselect='${expr}',asetpts=N/SR/TB[a]`);
      // FFmpeg 7 and later read a filter graph from a file with -/filter_complex; FFmpeg 6 (still used on Windows) needs -filter_complex_script.
      const cutArgs = opt => ['-i', a.path, opt, script, ...(video ? ['-map', '[v]', ...H264] : []), '-map', '[a]', ...(video ? AAC : o.codec), dest];
      try {
        try { await ff(ctx, cutArgs('-/filter_complex'), D - removed, 'Removing pauses from ' + label); }
        catch (e) { if (!/Unrecognized option|Option not found/i.test(String(e?.message || e))) throw e; await ff(ctx, cutArgs('-filter_complex_script'), D - removed, 'Removing pauses from ' + label); }
      }
      finally { await fs.rm(script, { force: true }); }
      return { path: dest, note: 'Removed ' + cut.length + ' pause' + (cut.length > 1 ? 's' : '') + ' (' + removed.toFixed(1) + ' s) from “' + base(a) + '”.' };
    }
    case 'fade': {
      const fi = num(String(opts['v-in'] || '1').match(/\d+(\.\d+)?/)?.[0], 0) * (String(opts['v-in']).startsWith('None') ? 0 : 1), fo = num(String(opts['v-out'] || '1').match(/\d+(\.\d+)?/)?.[0], 0) * (String(opts['v-out']).startsWith('None') ? 0 : 1);
      if (!fi && !fo) throw Error('Choose a fade in, a fade out, or both.');
      if (fi + fo > D) throw Error('The fades are longer than “' + a.name + '” (' + D.toFixed(1) + ' s).');
      const af = [fi && `afade=t=in:st=0:d=${fi}`, fo && `afade=t=out:st=${(D - fo).toFixed(3)}:d=${fo}`].filter(Boolean).join(',');
      if (a.kind === 'audio') { const o = audioOut(a); const dest = await save(base(a) + '-faded.' + o.f); if (!dest) return null; await ff(ctx, ['-i', a.path, '-vn', '-af', af, ...o.codec, dest], D, 'Fading ' + label); return { path: dest }; }
      const vf = [fi && `fade=t=in:st=0:d=${fi}`, fo && `fade=t=out:st=${(D - fo).toFixed(3)}:d=${fo}`].filter(Boolean).join(',') + ',format=yuv420p';
      const dest = await save(base(a) + '-faded.mp4'); if (!dest) return null;
      await ff(ctx, ['-i', a.path, '-map', '0:v:0', '-map', '0:a:0?', '-vf', vf, ...(a.hasAudio ? ['-af', af] : []), ...H264, ...AAC, dest], D, 'Fading ' + label);
      return { path: dest };
    }
    case 'loudness': {
      needAudio(a);
      const I = num(lab(opts['v-target'] || '-14').match(/-\d+/)?.[0], -14), target = `I=${I}:TP=-1.5:LRA=11`;
      // Two passes: measure first, then apply exactly, so the result lands on the target.
      const log = await analyse(ctx, ['-i', a.path, '-vn', '-af', 'loudnorm=' + target + ':print_format=json'], D, 'Measuring ' + label);
      const j = JSON.parse(log.slice(log.lastIndexOf('{'), log.lastIndexOf('}') + 1));
      const af = `loudnorm=${target}:measured_I=${j.input_i}:measured_TP=${j.input_tp}:measured_LRA=${j.input_lra}:measured_thresh=${j.input_thresh}:offset=${j.target_offset}:linear=true,aformat=sample_rates=48000`;
      const video = a.kind === 'video', o = audioOut(a), dest = await save(base(a) + '-' + Math.abs(I) + 'LUFS.' + (video ? (['mov', 'mp4'].includes(ext(a)) ? ext(a) : 'mp4') : o.f)); if (!dest) return null;
      await ff(ctx, ['-i', a.path, ...(video ? ['-map', '0:v:0', '-map', '0:a:0', '-c:v', 'copy'] : ['-vn']), '-af', af, ...(video ? AAC : o.codec), dest], D, 'Evening out ' + label);
      return { path: dest, note: '“' + base(a) + '” was ' + (+j.input_i).toFixed(1) + ' LUFS; the target is ' + I + ' LUFS.' };
    }
    case 'thumbnail': return thumbnail(ctx, a, opts, save);
    case 'socialsize': {
      const [W, H] = SOCIAL[Object.keys(SOCIAL).find(k => String(opts['v-size'] || '').startsWith(k)) || 'Instagram post 1080 × 1080'];
      const fill = opts['v-fill'] || 'Blurred background', src = a.previewPath || a.path;
      const dest = await save(base(a) + '-' + W + 'x' + H + '.jpg'); if (!dest) return null;
      let img;
      if (fill.startsWith('Crop')) img = sharp(src).rotate().resize(W, H, { fit: 'cover', position: 'attention' });
      else {
        const fg = await sharp(src).rotate().resize(W, H, { fit: 'inside' }).toBuffer();
        const bg = fill.startsWith('White') ? sharp({ create: { width: W, height: H, channels: 3, background: '#ffffff' } }) : sharp(await sharp(src).rotate().resize(W, H, { fit: 'cover' }).blur(40).modulate({ brightness: 0.85 }).toBuffer());
        img = bg.composite([{ input: fg, gravity: 'centre' }]);
      }
      await img.flatten({ background: '#ffffff' }).jpeg({ quality: 90, mozjpeg: true }).toFile(dest);
      return { path: dest };
    }
    case 'exif': {
      const src = a.path, meta = await sharp(src).metadata(), info = exifSummary(meta.exif);
      const f = ['jpeg', 'jpg'].includes(meta.format) ? 'jpg' : meta.format === 'heif' ? 'jpg' : ['png', 'webp', 'tiff', 'avif'].includes(meta.format) ? meta.format : 'jpg';
      const dest = await save(base(a) + '-clean.' + f); if (!dest) return null;
      // sharp writes no metadata unless asked; the colour profile is kept so colours don't shift.
      let p = sharp(src).rotate().keepIccProfile();
      p = f === 'jpg' ? p.jpeg({ quality: 95, mozjpeg: true }) : f === 'png' ? p.png() : f === 'webp' ? p.webp({ quality: 95 }) : f === 'tiff' ? p.tiff() : p.avif({ quality: 70 });
      await p.toFile(dest);
      const found = [info.gps && 'its location', (info.make || info.model) && 'the camera (' + [info.make, info.model].filter(Boolean).join(' ') + ')', info.date && 'the date taken (' + info.date + ')'].filter(Boolean);
      return { path: dest, note: '“' + a.name + '”: ' + (found.length ? 'removed ' + found.join(', ') + ' and other details.' : meta.exif ? 'removed the photo details (no location was stored).' : 'had no photo details; saved a clean copy anyway.') };
    }
    case 'irotate': {
      const o = opts['v-option'] || 'Rotate right 90°', src = a.previewPath || a.path;
      let p = sharp(src).rotate();
      p = o.startsWith('Rotate right') ? p.rotate(90) : o.startsWith('Rotate left') ? p.rotate(-90) : o.startsWith('Rotate 180') ? p.rotate(180) : o.includes('left-right') ? p.flop() : p.flip();
      const f = ['jpg', 'jpeg', 'png', 'webp', 'tiff', 'avif'].includes(ext(a)) ? ext(a).replace('jpeg', 'jpg') : 'jpg';
      const dest = await save(base(a) + '-' + (o.includes('Flip') ? 'flipped' : 'rotated') + '.' + f); if (!dest) return null;
      // A rotate step of its own first, so the flip/turn applies after the camera's orientation.
      await sharp(await p.toBuffer()).toFormat(f === 'jpg' ? 'jpeg' : f, f === 'jpg' ? { quality: 93 } : {}).toFile(dest);
      return { path: dest };
    }
    case 'aconvert': {
      needAudio(a);
      const o = audioOut(a, opts['v-option'] || 'MP3'); const dest = await save(base(a) + '.' + o.f); if (!dest) return null;
      await ff(ctx, ['-i', a.path, '-map', '0:a:0', '-vn', ...o.codec, dest], D, 'Converting ' + label);
      return { path: dest };
    }
    case 'avolume': {
      needAudio(a);
      const dB = num(lab(opts['v-option'] || '+6').match(/[+-]\d+/)?.[0], 6);
      const video = a.kind === 'video', o = audioOut(a), dest = await save(base(a) + (dB > 0 ? '-louder.' : '-quieter.') + (video ? 'mp4' : o.f)); if (!dest) return null;
      // A limiter stops a louder file from clipping.
      await ff(ctx, ['-i', a.path, ...(video ? ['-map', '0:v:0', '-map', '0:a:0', '-c:v', 'copy'] : ['-vn']), '-af', `volume=${dB}dB,alimiter=limit=0.95:level=false`, ...(video ? AAC : o.codec), dest], D, 'Changing the volume of ' + label);
      return { path: dest };
    }
  }
  throw Error('This tool isn’t available in this version.');
}

async function combine(ctx) {
  const { id, assets, opts = {} } = ctx;
  if (assets.length < 2) throw Error('Add at least two files to join.');
  const total = assets.reduce((n, a) => n + (a.duration || 0), 0);
  if (id === 'joinvideo') {
    const first = assets[0], W = even(first.width || 1920), H = even(first.height || 1080), inputs = [], parts = [];
    assets.forEach((a, i) => {
      inputs.push('-i', a.path);
      parts.push(`[${i}:v]scale=${W}:${H}:force_original_aspect_ratio=decrease,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=30,format=yuv420p[v${i}]`);
    });
    // A clip without sound gets silence of the same length (extra inputs after the files), so picture and sound stay together.
    let silent = assets.length;
    assets.forEach((a, i) => { if (a.hasAudio) parts.push(`[${i}:a:0]aformat=sample_rates=48000:channel_layouts=stereo[a${i}]`); else { inputs.push('-f', 'lavfi', '-t', ffTimeV155(a.duration), '-i', 'anullsrc=r=48000:cl=stereo'); parts.push(`[${silent++}:a]anull[a${i}]`); } });
    const chain = assets.map((_, i) => `[v${i}][a${i}]`).join('') + `concat=n=${assets.length}:v=1:a=1[v][a]`;
    const dest = await ctx.saveDialog(opts['v-outputname'] || 'Joined video.mp4'); if (!dest) return null;
    // 0.16.1 (F5): files in one format are joined as they are, without re-encoding.
    if (await joinCopy(ctx, assets, dest, total, 'Joining ' + assets.length + ' videos')) return { paths: [dest], note: 'Joined at ' + (first.width || W) + ' × ' + (first.height || H) + ' without re-encoding, because all the videos have the same format.' };
    await ff(ctx, [...inputs, '-filter_complex', parts.join(';') + ';' + chain, '-map', '[v]', '-map', '[a]', ...H264, ...AAC, dest], total, 'Joining ' + assets.length + ' videos');
    return { paths: [dest], note: 'Joined at ' + W + ' × ' + H + ', the size of the first video.' };
  }
  // ajoin: audio, end to end, with an optional crossfade.
  for (const a of assets) needAudio(a);
  const x = String(opts['v-cross'] || 'None').startsWith('None') ? 0 : num(String(opts['v-cross']).match(/\d+(\.\d+)?/)?.[0], 1);
  if (x && assets.some(a => a.duration <= x * 2)) throw Error('One file is shorter than twice the crossfade. Choose a shorter crossfade.');
  const inputs = assets.flatMap(a => ['-i', a.path]), norm = assets.map((_, i) => `[${i}:a:0]aformat=sample_rates=48000:channel_layouts=stereo[s${i}]`);
  let graph;
  if (!x) graph = norm.join(';') + ';' + assets.map((_, i) => `[s${i}]`).join('') + `concat=n=${assets.length}:v=0:a=1[a]`;
  else { const steps = []; let last = 's0'; for (let i = 1; i < assets.length; i++) { const out = i === assets.length - 1 ? 'a' : 'x' + i; steps.push(`[${last}][s${i}]acrossfade=d=${x}:c1=tri:c2=tri[${out}]`); last = out; } graph = norm.join(';') + ';' + steps.join(';'); }
  const o = audioOut({ kind: 'audio', name: 'x.' + String(opts['v-option'] || 'MP3').toLowerCase() }, opts['v-option'] || 'MP3');
  const dest = await ctx.saveDialog('Joined audio.' + o.f); if (!dest) return null;
  await ff(ctx, [...inputs, '-filter_complex', graph, '-map', '[a]', ...o.codec, dest], total, 'Joining ' + assets.length + ' files');
  return { paths: [dest] };
}

// Thumbnail: a frame (or picture), the size for the platform, and a headline in big type.
async function thumbnail(ctx, a, opts, save) {
  const sizes = { 'YouTube 1280 × 720': [1280, 720], 'Square 1080 × 1080': [1080, 1080], 'Shorts or Reels cover 1080 × 1920': [1080, 1920] };
  const [W, H] = sizes[Object.keys(sizes).find(k => String(opts['v-size'] || '').startsWith(k.split(' ')[0])) || 'YouTube 1280 × 720'];
  const dest = await save(base(a) + '-thumbnail.jpg'); if (!dest) return null;
  let src = a.previewPath || a.path;
  if (a.kind === 'video') {
    const t = Math.max(0, Math.min((a.duration || 1) - 0.1, num(opts['v-time'], (a.duration || 2) / 2)));
    src = path.join(path.dirname(dest), 'frame.png');
    await ff(ctx, ['-ss', ffTimeV155(t), '-i', a.path, '-frames:v', '1', src], 1, 'Taking the frame');
  }
  const title = String(opts['v-title'] || '').trim().slice(0, 90), yellow = String(opts['v-style'] || '').startsWith('Yellow');
  const layers = [];
  if (title) {
    // Wrap the headline to about 18 characters a line, at most 3 lines, and size it to the frame.
    const words = title.split(/\s+/), lines = []; for (const w of words) { const l = lines[lines.length - 1]; if (l && (l + ' ' + w).length <= 18) lines[lines.length - 1] = l + ' ' + w; else lines.push(w); }
    // Heavy capitals are about 0.68 em wide on average; the longest line fills at most 90% of the width.
    const shown = lines.slice(0, 3), longest = Math.max(...shown.map(l => l.length)), size = Math.round(Math.min(W * 0.9 / (longest * 0.68), H * 0.55 / (shown.length * 1.12), W / 6)), lh = size * 1.12;
    const esc = s => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]);
    const y0 = H - Math.round(H * 0.07) - lh * (shown.length - 1);
    const text = shown.map((l, i) => `<text x="${Math.round(W * 0.05)}" y="${Math.round(y0 + i * lh)}">${esc(l.toUpperCase())}</text>`).join('');
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0.35" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="${yellow ? 0.35 : 0.72}"/></linearGradient></defs><rect width="${W}" height="${H}" fill="url(#g)"/>`
      + `<g font-family="Helvetica Neue, Helvetica, Arial, sans-serif" font-weight="900" font-size="${size}" fill="${yellow ? '#FFE600' : '#ffffff'}" stroke="#000" stroke-width="${yellow ? Math.round(size / 9) : 0}" paint-order="stroke" stroke-linejoin="round">${text}</g></svg>`;
    layers.push({ input: Buffer.from(svg) });
  }
  await sharp(src).rotate().resize(W, H, { fit: 'cover', position: 'attention' }).composite(layers).jpeg({ quality: 90, mozjpeg: true }).toFile(dest);
  if (a.kind === 'video') await fs.rm(src, { force: true });
  return { path: dest };
}

module.exports = { has, run, KINDS, COMBINE, exifSummary, trimCopy, joinCopy, keyframeNear, cleanEnd, mediaInfo };
