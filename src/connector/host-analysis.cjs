'use strict';
/* 0.20: main-process side of the "analysis" wishlist tools (Seeing and hearing): find_moments, get_source_frames,
   find_people, describe_sound, search_sounds (filters on top of the renderer's search), mix_report, hook_check, and the
   loudness of a finished render (measureRender, called by the render queue in main.cjs).
   Everything runs on this computer: ffmpeg (argument arrays, never a shell) and the signed Swift helper "seeing"
   (Vision and SoundAnalysis). Results are cached per file (path, size and change time) in the app's data folder.
   handlers: tool name -> async (args, context, editor, {assets, allowed}) => data */
const fsp = require('node:fs/promises'), fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto'), { spawn } = require('node:child_process');
const A = require('../engines/analysis-v20.cjs'), B = require('../engines/beats.cjs');
const VERSION = 4, MAX_SECONDS = 1800;
const r2 = x => Math.round(x * 100) / 100;
const fail = m => { throw Object.assign(Error(m), { plain: true }); };

module.exports = deps => {
  const { app, ffmpeg } = deps;
  const cacheDir = () => path.join(app.getPath('userData'), 'analysis-cache');
  const temp = () => path.join(app.getPath('userData'), 'analysis-cache', 'tmp');
  const seeingBin = () => deps.nativeBin('seeing');
  // rendered mixes of the last session are not needed again
  try { fs.rmSync(temp(), { recursive: true, force: true }); } catch {}

  // A program with an argument list. Resolves {out (Buffer), err (string)}.
  function exec(bin, args, { limit = 600000, raw = false, any = false } = {}) {
    return new Promise((resolve, reject) => {
      const p = spawn(bin, args, { windowsHide: true }), parts = []; let err = '', size = 0;
      const timer = setTimeout(() => { p.kill('SIGKILL'); reject(Error('The analysis took too long.')); }, limit);
      p.stdout.on('data', d => { size += d.length; if (size < 600e6) parts.push(d); });
      p.stderr.on('data', d => { err += d; if (err.length > 4e6) err = err.slice(-2e6); });
      p.on('error', e => { clearTimeout(timer); reject(e); });
      p.on('close', code => { clearTimeout(timer); if (code === 0 || any) resolve({ out: Buffer.concat(parts), err, code }); else reject(Error((raw ? '' : 'Analysis failed: ') + (err.trim().split('\n').pop() || 'code ' + code))); });
    });
  }
  // One heavy analysis at a time, so several calls do not fight over the processor.
  let chain = Promise.resolve();
  const queue = fn => { const run = chain.then(fn, fn); chain = run.catch(() => {}); return run; };

  // ---------------------------------------------------------------- cache
  const keyOf = async (file, what) => { const st = await fsp.stat(file); return crypto.createHash('sha1').update([VERSION, what, file, st.size, Math.round(st.mtimeMs)].join('|')).digest('hex').slice(0, 24); };
  async function cached(file, what, make) {
    const key = await keyOf(file, what), f = path.join(cacheDir(), what + '-' + key + '.json');
    try { return JSON.parse(await fsp.readFile(f, 'utf8')); } catch {}
    const value = await make(key);
    await fsp.mkdir(cacheDir(), { recursive: true }); await fsp.writeFile(f, JSON.stringify(value));
    return value;
  }
  async function peekCache(file, what) { try { const key = await keyOf(file, what); return JSON.parse(await fsp.readFile(path.join(cacheDir(), what + '-' + key + '.json'), 'utf8')); } catch { return null; } }

  // ---------------------------------------------------------------- files
  // What ffmpeg says about a file: length, and whether it has picture and sound.
  async function info(file) {
    const { err } = await exec(ffmpeg, ['-hide_banner', '-i', file], { any: true, limit: 30000 });
    const d = /Duration: (\d+):(\d+):([\d.]+)/.exec(err), duration = d ? +d[1] * 3600 + +d[2] * 60 + +d[3] : 0;
    if (!duration) fail('This file could not be read as video or sound.');
    return { duration, video: /Stream #[^\n]*Video:/.test(err) && !/Video: (mjpeg|png)[^\n]*attached pic/.test(err), audio: /Stream #[^\n]*Audio:/.test(err) };
  }
  // The project's state from the editor window (the same call get_frames uses).
  async function projectState(editor, project_id, any) { return editor('_state', { project_id, time: 0, any: !!any }); }
  const assetPath = id => { try { return deps.asset(id).path; } catch { return null; } };
  // A source file from asset_id, clip_id or file. Returns {file, asset, clip, offset (timeline seconds of the clip start)}.
  async function source(args, context, editor, allowed) {
    if (args.file) return { file: await allowed(args.file, context.folders, 'media file') };
    if (!args.project_id) fail('Give project_id with asset_id or clip_id, or a file.');
    const { state } = await projectState(editor, args.project_id, !args.clip_id), sp = Number(state.speed) || 1;
    if (args.clip_id) {
      let at = 0; for (const c of state.clips || []) { if (c.id === args.clip_id) { const f = assetPath(c.asset); if (!f) fail('The media of that clip is missing.'); return { file: f, clip: c, offset: at, speed: sp, state }; } at += (c.end - c.start) / sp; }
      fail(`There is no clip with id "${args.clip_id}". Clip ids are in get_project.`);
    }
    if (args.asset_id) { if (!(state.assets || []).some(a => a.id === args.asset_id)) fail(`The project has no media with id "${args.asset_id}". Media ids are in get_project.`); const f = assetPath(args.asset_id); if (!f) fail('That media file is missing.'); return { file: f, state, speed: sp }; }
    fail('Give asset_id or clip_id.');
  }

  // ---------------------------------------------------------------- picture
  const SW = 64, SH = 64;
  async function greyFrames(file, fps, { start = 0, seconds = MAX_SECONDS } = {}) {
    const { out } = await exec(ffmpeg, ['-v', 'error', '-ss', String(start), '-t', String(seconds), '-i', file, '-an', '-vf', `fps=${fps},scale=${SW}:${SH},format=gray`, '-f', 'rawvideo', 'pipe:1']);
    const n = Math.floor(out.length / (SW * SH)), frames = [];
    for (let i = 0; i < n; i++) frames.push(new Uint8Array(out.buffer, out.byteOffset + i * SW * SH, SW * SH));
    return frames;
  }
  async function seeing(args) { const { out } = await exec(seeingBin(), args); return JSON.parse(out.toString('utf8')); }
  async function wav16k(file, dir) { const f = path.join(dir, 'sound.wav'); await exec(ffmpeg, ['-v', 'error', '-y', '-t', String(MAX_SECONDS), '-i', file, '-vn', '-ac', '1', '-ar', '16000', f]); return f; }

  // ---------------------------------------------------------------- find_moments
  const KINDS = ['motion', 'impact', 'shot_change', 'faces_appear', 'looking_at_camera', 'laughter', 'cheering'];
  async function momentsOf(file) {
    return cached(file, 'moments', async () => {
      const i = await info(file), out = { duration: r2(i.duration), video: i.video, audio: i.audio, moments: [], notes: [] };
      if (i.duration > MAX_SECONDS) out.notes.push('Only the first ' + MAX_SECONDS / 60 + ' minutes were analysed.');
      let series = null, cuts = [];
      if (i.video) {
        const fps = 10, frames = await greyFrames(file, fps); series = A.pictureSeries(frames, SW, SH, fps);
        cuts = A.shotChanges(series); out.moments.push(...cuts, ...A.motionMoments(series, cuts));
        try { const rate = i.duration > 120 ? 1 : 2, f = await seeing(['faces', file, String(rate), String(MAX_SECONDS)]); out.moments.push(...A.faceMoments(f.frames, { rate })); }
        catch (e) { out.notes.push('Faces could not be checked: ' + e.message); out.faces_failed = true; }
      }
      if (i.audio) {
        try { const samples = await B.decode(ffmpeg, file); if (series) out.moments.push(...A.impacts(B.onsets(samples), B.RATE / 128, series, cuts)); }
        catch (e) { out.notes.push('The sound could not be read for impacts: ' + e.message); }
        const dir = await fsp.mkdtemp(path.join(await fsp.mkdir(temp(), { recursive: true }).then(() => temp()), 'm-'));
        try { const w = await seeing(['sounds', await wav16k(file, dir)]); out.moments.push(...A.soundMoments(w.windows)); out.sound_labels = w.labels; }
        catch (e) { out.notes.push('Laughter and cheering could not be checked: ' + e.message); out.sounds_failed = true; }
        finally { await fsp.rm(dir, { recursive: true, force: true }).catch(() => {}); }
      }
      return out;
    });
  }
  async function findMoments(args, context, editor, { allowed }) {
    const src = await source(args, context, editor, allowed), want = new Set(args.kinds?.length ? args.kinds : KINDS);
    const r = await queue(() => momentsOf(src.file));
    let list = r.moments.filter(m => want.has(m.kind));
    // a clip: only the part used on the timeline, with its timeline time
    if (src.clip) { const c = src.clip; list = list.filter(m => m.time >= c.start - 0.01 && m.time <= c.end + 0.01).map(m => ({ ...m, timeline_time: r2(src.offset + (m.time - c.start) / src.speed) })); }
    const per = Math.max(1, Math.min(30, args.max_per_kind || 8)), moments = A.pickMoments(list, { per });
    const missing = [], notes = [...r.notes];
    if (!r.video) for (const k of ['motion', 'impact', 'shot_change', 'faces_appear', 'looking_at_camera']) if (want.has(k)) missing.push(k + ' (no picture)');
    if (!r.audio) for (const k of ['impact', 'laughter', 'cheering']) if (want.has(k)) missing.push(k + ' (no sound)');
    if (r.faces_failed) missing.push('faces_appear', 'looking_at_camera');
    if (r.sounds_failed) missing.push('laughter', 'cheering');
    const found = {}; for (const m of moments) found[m.kind] = (found[m.kind] || 0) + 1;
    return {
      file: path.basename(src.file), duration: r.duration, ...(src.clip ? { clip_id: src.clip.id, source_range: [r2(src.clip.start), r2(src.clip.end)] } : {}),
      moments, found, ...(missing.length ? { not_checked: [...new Set(missing)] } : {}),
      how: 'Times are seconds in the source file' + (src.clip ? ' (timeline_time: on the edited timeline)' : '') + '. Motion and shot changes from the picture at 10 frames a second; impacts are a sharp sound with a jump in motion; faces and gaze from macOS Vision (looking_at_camera: face turned within about 15 degrees); laughter and cheering (cheering includes applause and crowd noise) from the macOS sound classifier. Scores compare moments within this file.',
      ...(notes.length ? { notes } : {})
    };
  }

  // ---------------------------------------------------------------- contact sheets
  async function sheet(cells, label, { below = false } = {}) {
    const sharp = require('sharp'); sharp.cache(false);
    const n = cells.length, cols = n <= 4 ? Math.min(2, n) : n <= 9 ? 3 : n <= 16 ? 4 : 6, w = Math.max(...cells.map(c => c.w)), h = Math.max(...cells.map(c => c.h)), rows = Math.ceil(n / cols), gap = 6;
    const tag = text => { const width = Math.max(60, 10 + 8.6 * text.length); return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="26"><rect width="${width}" height="26" rx="4" fill="#000" fill-opacity="0.7"/><text x="${width / 2}" y="18" font-family="Helvetica, Arial, sans-serif" font-size="15" fill="#fff" text-anchor="middle">${text.replace(/[<>&"]/g, '')}</text></svg>`); };
    const layers = cells.flatMap((c, i) => { const left = (i % cols) * (w + gap) + Math.round((w - c.w) / 2), top = Math.floor(i / cols) * (h + gap); return [{ input: c.buf, left, top }, { input: tag(label(c)), left: (i % cols) * (w + gap) + 6, top: below ? top + h - 30 : top + 6 }]; });
    return sharp({ create: { width: cols * w + (cols - 1) * gap, height: rows * h + (rows - 1) * gap, channels: 3, background: '#202020' } }).composite(layers).jpeg({ quality: 74 }).toBuffer();
  }
  async function getSourceFrames(args, context, editor, { allowed }) {
    const src = await source(args, context, editor, allowed), i = await info(src.file);
    if (!i.video) fail('That file has no picture.');
    const lo = src.clip ? src.clip.start : 0, hi = src.clip ? src.clip.end : i.duration;
    let times = (args.times || []).map(Number).filter(t => t >= 0);
    if (!times.length) { const every = args.every_seconds || Math.max(0.5, (hi - lo) / 12); for (let t = lo; t < hi - 0.05 && times.length < 60; t += every) times.push(t); }
    times = [...new Set(times.map(r2))].sort((a, b) => a - b);
    const outside = times.filter(t => t > i.duration); times = times.filter(t => t <= i.duration);
    if (!times.length) fail('Every time is past the end of the file (' + r2(i.duration) + ' s).');
    const all = times.length; times = times.slice(0, 24);
    const cell = times.length <= 4 ? 480 : times.length <= 12 ? 360 : 260, sharp = require('sharp'); sharp.cache(false);
    const cells = [];
    for (const t of times) {
      // ffmpeg applies the rotation flag of phone videos by default, so portrait clips come out upright
      const { out } = await exec(ffmpeg, ['-v', 'error', '-ss', String(Math.max(0, Math.min(t, i.duration - 0.04))), '-i', src.file, '-frames:v', '1', '-an', '-vf', `scale=${cell}:${cell}:force_original_aspect_ratio=decrease`, '-f', 'image2pipe', '-c:v', 'png', 'pipe:1']);
      if (!out.length) continue; const m = await sharp(out).metadata(); cells.push({ buf: out, w: m.width, h: m.height, t });
    }
    if (!cells.length) fail('No frame could be read from that file.');
    const image = await sheet(cells, c => c.t + ' s');
    return { text: `${cells.length} frames of the source file "${path.basename(src.file)}" (not the edited timeline) at ${cells.map(c => c.t).join(', ')} s, left to right, top to bottom. The file is ${r2(i.duration)} s long.${all > times.length ? ` ${all - times.length} more were left out (24 at most).` : ''}${outside.length ? ' Past the end and left out: ' + outside.join(', ') + ' s.' : ''}`, image: { data: image.toString('base64'), mimeType: 'image/jpeg' } };
  }

  // ---------------------------------------------------------------- get_folder_frames
  /* 0.21: one picture per file of a folder of footage, on one sheet, so shots can be chosen (and files to leave out can
     be seen) before anything is imported. Only folders the person allowed are read. */
  async function getFolderFrames(args, context, editor, { allowed }) {
    const folder = await allowed(args.folder, context.folders || [], 'folder');
    const want = args.kind || 'video', VID = /\.(mp4|mov|m4v|webm|mkv|avi)$/i, IMG = /\.(jpe?g|png|webp|heic)$/i;
    let names = (await fsp.readdir(folder, { withFileTypes: true })).filter(e => e.isFile() && !e.name.startsWith('.') && (want === 'image' ? IMG.test(e.name) : want === 'all' ? VID.test(e.name) || IMG.test(e.name) : VID.test(e.name))).map(e => e.name).sort();
    const total = names.length, offset = Math.max(0, Math.floor(args.offset || 0)), limit = Math.max(1, Math.min(48, Math.floor(args.limit || 48)));
    names = names.slice(offset, offset + limit); if (!names.length) fail(total ? 'There are only ' + total + ' files of that kind in the folder.' : 'There is no ' + (want === 'all' ? 'video or picture' : want) + ' in that folder.');
    const cell = names.length <= 12 ? 300 : names.length <= 24 ? 240 : 190, sharp = require('sharp'); sharp.cache(false); const cells = [], rows = [];
    for (const [k, name] of names.entries()) {
      const file = path.join(folder, name), n = offset + k;
      try {
        let dur = null, at = 0; if (VID.test(name)) { const i = await info(file); dur = i.duration; at = Math.max(0, Math.min(dur * 0.4, dur - 0.1)); }
        const { out } = await exec(ffmpeg, ['-v', 'error', ...(dur != null ? ['-ss', String(at)] : []), '-i', file, '-frames:v', '1', '-an', '-vf', `scale=${cell}:${cell}:force_original_aspect_ratio=decrease`, '-f', 'image2pipe', '-c:v', 'png', 'pipe:1']);
        if (!out.length) { rows.push([n, name, dur == null ? null : r2(dur), 'unreadable']); continue; }
        const m = await sharp(out).metadata(); cells.push({ buf: out, w: m.width, h: m.height, n }); rows.push([n, name, dur == null ? null : r2(dur)]);
      } catch { rows.push([n, name, null, 'unreadable']); }
    }
    if (!cells.length) fail('No picture could be read from those files.');
    const image = await sheet(cells, c => '#' + c.n);
    return { text: JSON.stringify({ folder, total, shown: cells.length, columns: 'number, name, seconds', files: rows, ...(offset + limit < total ? { more: 'Call again with offset ' + (offset + limit) + '.' } : {}), note: 'One frame per file (videos: 40 percent in), labelled with the number in this list. Use get_source_frames with file for more frames of one clip.' }), image: { data: image.toString('base64'), mimeType: 'image/jpeg' } };
  }

  // ---------------------------------------------------------------- find_people
  async function peopleOf(file) {
    return cached(file, 'people', async key => {
      const i = await info(file); if (!i.video) return { people: [], duration: 0 };
      const dir = path.join(cacheDir(), 'people-' + key); await fsp.mkdir(dir, { recursive: true });
      const rate = i.duration <= 20 ? 2 : i.duration <= 120 ? 1 : 0.5;
      const r = await seeing(['people', file, String(rate), String(MAX_SECONDS), dir]);
      return { duration: r2(i.duration), rate, folder: dir, people: r.people.map(p => ({ t: p.t, box: p.box, print: p.print, colour: p.colour, crop: p.crop })) };
    });
  }
  async function findPeople(args, context, editor) {
    const { state, name } = await projectState(editor, args.project_id, true), sp = Number(state.speed) || 1;
    const videos = (state.assets || []).filter(a => a.kind === 'video').slice(0, 40), sightings = [], notes = [];
    if (!videos.length) fail('The project has no video files.');
    for (const a of videos) {
      const f = assetPath(a.id); if (!f) { notes.push((a.name || a.id) + ': file missing'); continue; }
      try { const r = await queue(() => peopleOf(f)); for (const p of r.people.filter(A.usable)) sightings.push({ ...p, file: a.id, name: a.name || path.basename(f), folder: r.folder }); }
      catch (e) { notes.push((a.name || a.id) + ': ' + e.message); }
    }
    if ((state.assets || []).filter(a => a.kind === 'video').length > 40) notes.push('Only the first 40 video files were checked.');
    if (!sightings.length) return { project: name, people: [], note: 'Nobody was found in the video files.', ...(notes.length ? { notes } : {}) };
    const all = A.clusterPeople(sightings), groups = all.filter(g => g.length >= 3 || sightings.length < 8), unsure = all.length - groups.length;
    // where each file is on the timeline, to say who is shown
    const real = (state.clips || []).filter(c => c.asset !== 'blank'); let at = 0; const uses = [];
    for (const c of state.clips || []) { const len = (c.end - c.start) / sp; if (c.asset !== 'blank') uses.push({ asset: c.asset, start: c.start, end: c.end, at }); at += len; }
    const people = groups.slice(0, 26).map((g, k) => {
      const id = A.letter(k), byFile = {};
      for (const i of g) (byFile[sightings[i].file] = byFile[sightings[i].file] || []).push(sightings[i].t);
      const names = {}; for (const i of g) { const c = A.colourName(sightings[i].colour); names[c] = (names[c] || 0) + 1; }
      const top = Object.entries(names).sort((p, q) => q[1] - p[1])[0][0];
      const onTimeline = [];
      for (const u of uses) for (const t of byFile[u.asset] || []) if (t >= u.start - 0.3 && t <= u.end + 0.3) onTimeline.push(r2(u.at + Math.max(0, t - u.start) / sp));
      return { person: id, top_colour: top, sightings: g.length, files: Object.entries(byFile).map(([asset_id, ts]) => ({ asset_id, name: sightings[g[0]].file === asset_id ? sightings[g[0]].name : (videos.find(v => v.id === asset_id)?.name || asset_id), seen: A.ranges(ts) })), on_timeline: onTimeline.length ? A.ranges(onTimeline, 1.6) : [], rep: A.representative(g, sightings) };
    });
    const sharp = require('sharp'); sharp.cache(false); const cells = [];
    for (const p of people) { const s = sightings[p.rep]; try { const buf = await sharp(path.join(s.folder, s.crop)).resize({ width: 150, height: 240, fit: 'contain', background: '#202020' }).png().toBuffer(); cells.push({ buf, w: 150, h: 240, p: p.person }); } catch {} delete p.rep; }
    const shown = people.filter(p => p.on_timeline.length).map(p => p.person), missing = people.filter(p => !p.on_timeline.length).map(p => p.person);
    const data = {
      project: name, people, timeline: { shown, missing, clips_checked: real.length },
      how: 'People are found with macOS Vision at ' + (sightings.length ? 'about 1 to 2 looks a second' : '') + ' and grouped by how alike their pictures and clothing colours are. This can merge two people who dress alike or split one person seen from different angles or light: check the contact sheet. Sightings are times in each source file; on_timeline gives timeline seconds. Someone too small or hidden behind others is not seen.',
      ...(groups.length > 26 || unsure ? { note: (Math.max(0, groups.length - 26) + unsure) + ' small groups (seen fewer than 3 times) were left out.' } : {}), ...(notes.length ? { notes } : {})
    };
    if (!cells.length) return data;
    const image = await sheet(cells.map(c => ({ ...c, h: c.h + 34 })), c => 'Person ' + c.p, { below: true });
    return { text: JSON.stringify(data), image: { data: image.toString('base64'), mimeType: 'image/jpeg' } };
  }

  // ---------------------------------------------------------------- sounds
  async function ebur(file, { from = 0, seconds = 1200 } = {}) {
    const { err } = await exec(ffmpeg, ['-hide_banner', '-nostats', '-ss', String(from), '-t', String(seconds), '-i', file, '-vn', '-af', 'ebur128=framelog=info:peak=true', '-f', 'null', '-']);
    return A.parseEbur(err);
  }
  async function soundOf(file) {
    return cached(file, 'sound', async () => {
      const samples = await B.decode(ffmpeg, file), duration = samples.length / B.RATE;
      const beat = B.analyse(samples), curve = A.energyCurve(B.energy(samples), 0.1, 1), spec = A.spectrum(samples, B.RATE);
      let loud = { integrated: null, true_peak: null, range: null }; try { loud = await ebur(file); } catch {}
      const secs = A.sections(curve, { beats: beat.downbeats || [] }), tags = A.moodTags({ bpm: beat.bpm, curve, mode: spec.mode, centroid: spec.centroid, lufs: loud.integrated });
      let shape = null; if (duration <= 20) { try { shape = require('../engines/sound-library.cjs').shape(samples, B.RATE); } catch {} }
      return { shape, duration: r2(duration), bpm: beat.bpm || null, beats: (beat.beats || []).length, key: spec.key, key_confidence: spec.confidence, brightness_hz: spec.centroid, lufs: loud.integrated, true_peak: loud.true_peak, loudness_range: loud.range, energy: A.energyWord(A.energyScore({ lufs: loud.integrated, bpm: beat.bpm, centroid: spec.centroid, curve })), energy_score: A.energyScore({ lufs: loud.integrated, bpm: beat.bpm, centroid: spec.centroid, curve }), energy_per_second: curve, sections: secs, tags };
    });
  }
  const summary = s => ({ bpm: s.bpm, energy: s.energy, tags: s.tags, lufs: s.lufs, key: s.key });
  async function soundFile(args, editor) {
    if (args.sound_id) { const f = await deps.soundFile?.(args.sound_id); if (!f) fail('There is no sound with that sound_id. Use search_sounds.'); return { file: f }; }
    if (!args.project_id) fail('Give sound_id, or project_id with audio_id or asset_id.');
    const { state } = await projectState(editor, args.project_id, true);
    if (args.audio_id) {
      const t = (state.audioClips || []).find(x => x.id === args.audio_id) || (state.music && args.audio_id === 'music' ? state.music : null);
      if (!t) fail(`There is no audio clip with id "${args.audio_id}". Audio ids are in get_project (audio_clips).`);
      const f = assetPath(t.asset); if (!f) fail('The file of that audio clip is missing.'); return { file: f, clip: t };
    }
    if (args.asset_id) { const f = assetPath(args.asset_id); if (!f || !(state.assets || []).some(a => a.id === args.asset_id)) fail('The project has no media with that id.'); return { file: f }; }
    fail('Give sound_id, audio_id or asset_id.');
  }
  async function describeSound(args, context, editor) {
    const { file, clip } = await soundFile(args, editor), s = await queue(() => soundOf(file));
    const curve = s.energy_per_second, long = curve.length > 120;
    const out = {
      file: path.basename(file), seconds: s.duration, tempo_bpm: s.bpm, key: s.key || 'not clear', ...(s.key ? { key_confidence: s.key_confidence } : {}),
      ...(s.shape ? { shape: { starts_at: s.shape.startAt, arrives_at: s.shape.arriveAt, peak_at: s.shape.peakAt, place_by: s.shape.anchor, place_at: s.shape.anchorAt, attack_ms: s.shape.attackMs, decay_ms: s.shape.decayMs, peak_db: s.shape.peakDb, brightness_hz: s.shape.brightnessHz, feel: s.shape.feel.join(', '), note: 'place_at is the moment of the sound that should land on the picture (add_sound with align_hit does this).' } } : {}),
      loudness_lufs: s.lufs, true_peak_dbtp: s.true_peak, loudness_range_lu: s.loudness_range, energy: s.energy, energy_score: s.energy_score, brightness_hz: s.brightness_hz, tags: s.tags, sections: s.sections,
      energy_per_second: long ? undefined : curve, ...(long ? { energy_every_2_seconds: curve.filter((_, i) => i % 2 === 0) } : {}),
      ...(clip ? { used_part: { source_in: r2(clip.sourceIn || 0), seconds: r2((clip.end - clip.start)) } } : {}),
      how: 'energy_per_second is loudness against the loudest parts of this sound (0 quiet, 100 loudest); energy and energy_score (0-100) compare sounds, from loudness, tempo and brightness. Sections and tags are estimated from loudness, tempo, key and brightness, not by listening. Up to 20 minutes are read.'
    };
    if (args.sound_id) soundIndex.set(args.sound_id, summary(s)), saveIndex();
    return out;
  }
  // sound_id -> short summary, so search_sounds can show tags without opening the file
  const soundIndex = new Map(); let indexLoaded = false, indexSaving = null;
  const indexFile = () => path.join(cacheDir(), 'sound-index-' + VERSION + '.json');
  function loadIndex() { if (indexLoaded) return; indexLoaded = true; try { for (const [k, v] of Object.entries(JSON.parse(fs.readFileSync(indexFile(), 'utf8')))) soundIndex.set(k, v); } catch {} }
  function saveIndex() { clearTimeout(indexSaving); indexSaving = setTimeout(() => { fsp.mkdir(cacheDir(), { recursive: true }).then(() => fsp.writeFile(indexFile(), JSON.stringify(Object.fromEntries([...soundIndex].slice(-20000))))).catch(() => {}); }, 300); }
  async function searchSounds(args, context, editor) {
    loadIndex();
    const { bpm_min, bpm_max, energy, mood, ...rest } = args, filtered = bpm_min != null || bpm_max != null || energy || mood;
    const want = Math.min(50, args.limit || 20), r = await editor('search_sounds', { ...rest, limit: filtered ? 50 : want });
    /* 0.21: a pack's own catalogue words decide energy and mood where there are any (measured loudness cannot: every
       mastered track is loud, so calm ambient music read as "high"); the measurement is used for sounds without a catalogue */
    const LOW = /\b(calm|chill|ambient|soft|relax\w*|peaceful|gentle|dreamy|minimal|meditat\w*|sleep|lofi|mellow|warm|tender|quiet|slow)\b/, HIGH = /\b(energetic|upbeat|driving|action|powerful|intense|hype|sport\w*|epic|aggressive|party|workout|fast|punchy|festival|dance)\b/;
    const byWords = x => { const v = x.vibes; if (!v) return null; const hi = HIGH.test(v), lo = LOW.test(v); return { energy: hi && !lo ? 'high' : lo && !hi ? 'low' : 'medium', tags: v.split(' ') }; };
    const fits = s => s && (bpm_min == null || (s.bpm && s.bpm >= bpm_min)) && (bpm_max == null || (s.bpm && s.bpm <= bpm_max)) && (!energy || s.energy === energy) && (!mood || (s.tags || []).includes(mood));
    let budget = filtered ? 8 : 3, analysed = 0, unknown = 0; const started = Date.now(), out = [];
    for (const x of r.sounds || []) {
      let s = soundIndex.get(x.sound_id); const cw = byWords(x); if (cw) s = { ...(s || {}), ...cw, bpm: (s && s.bpm) || x.bpm || null };
      // analyse on demand: a handful per call, music first, and never more than about 12 s in all
      if (!s && budget > 0 && Date.now() - started < 12000 && (filtered || x.kind === 'music' || x.seconds >= 8)) {
        budget--; try { const f = await deps.soundFile?.(x.sound_id); if (f) { s = summary(await queue(() => soundOf(f))); soundIndex.set(x.sound_id, s); analysed++; } } catch {}
      }
      const lib = !s && deps.soundLib ? (() => { try { return deps.soundLib().item(x.sound_id); } catch { return null; } })() : null;
      const item = { ...x, ...(s ? { tags: s.tags, energy: s.energy, ...(s.bpm ? { bpm: s.bpm } : {}), ...(s.lufs != null ? { loudness_lufs: s.lufs } : {}) } : lib?.loudness != null ? { loudness_approx_db: lib.loudness } : {}) };
      if (filtered) { if (!s) { unknown++; continue; } if (!fits(s)) continue; }
      out.push(item); if (out.length >= want) break;
    }
    if (analysed) saveIndex();
    const notes = [r.note].filter(Boolean);
    if (filtered && unknown) notes.push(unknown + ' matching sounds are not analysed yet, so the filters could not check them. Ask again to analyse a few more, or use describe_sound.');
    if (!filtered && (r.sounds || []).some(x => !soundIndex.has(x.sound_id))) notes.push('Sounds without tags are not analysed yet; describe_sound analyses one.');
    return { sounds: out, ...(r.online ? { online: r.online } : {}), ...(r.online_note ? { online_note: r.online_note } : {}), ...(notes.length ? { notes } : {}) };
  }

  // ---------------------------------------------------------------- the final mix
  const mixes = new Map();
  async function mixOf(state) {
    const key = crypto.createHash('sha1').update(JSON.stringify({ c: state.clips, a: state.audioClips, m: state.music, v: state.voiceover, au: state.audio, h: state.hiddenTracks, s: state.speed })).digest('hex');
    const have = mixes.get(key); if (have && fs.existsSync(have)) return have;
    await fsp.mkdir(temp(), { recursive: true }); const file = path.join(temp(), 'mix-' + key.slice(0, 16) + '.wav');
    await deps.job(() => deps.exportProject(state, { format: 'Audio only', audio: 'WAV', resolution: '720p' }, async () => file));
    for (const [k, f] of mixes) if (k !== key) { fsp.unlink(f).catch(() => {}); mixes.delete(k); }
    mixes.set(key, file); return file;
  }
  async function levelsOf(file, { from = 0, seconds = MAX_SECONDS } = {}) {
    const { out } = await exec(ffmpeg, ['-v', 'error', '-ss', String(from), '-t', String(seconds), '-i', file, '-vn', '-ac', '1', '-ar', String(B.RATE), '-f', 'f32le', 'pipe:1']);
    const x = new Float32Array(Math.floor(out.length / 4)); for (let i = 0; i < x.length; i++) x[i] = out.readFloatLE(i * 4);
    return x;
  }
  async function mixReport(args, context, editor) {
    const { state, name } = await projectState(editor, args.project_id), sp = Number(state.speed) || 1;
    const duration = (state.clips || []).reduce((n, c) => n + c.end - c.start, 0) / sp;
    const file = await mixOf(state), loud = await ebur(file), target = args.target_lufs ?? -14;
    const { out: raw } = await exec(ffmpeg, ['-v', 'error', '-i', file, '-f', 'f32le', '-ac', '2', 'pipe:1']);
    const st = new Float32Array(Math.floor(raw.length / 4)); for (let i = 0; i < st.length; i++) st[i] = raw.readFloatLE(i * 4);
    const clips = A.clipping(st, 48000 * 2).map(c => ({ start: c.start, end: c.end }));
    const mono = await levelsOf(file), lv = Array.from(B.energy(mono)), gaps = A.silentGaps(lv, 0.1, { floor: -50, min: 0.4 });
    // each sound on its own, at its place on the timeline, to find where they clash
    const sources = [], lines = state.transcript || [];
    const place = async (assetId, from, len, at, gainDb, label, kind) => {
      const f = assetPath(assetId); if (!f || len <= 0) return;
      try { const x = await levelsOf(f, { from, seconds: len }), e = B.energy(x), levels = new Array(Math.ceil(duration / 0.1)).fill(-120), o = Math.round(at / 0.1);
        for (let i = 0; i < e.length; i++) if (o + i >= 0 && o + i < levels.length) levels[o + i] = e[i] + gainDb;
        sources.push({ name: label, kind, levels }); } catch {}
    };
    const db = v => 20 * Math.log10(Math.max(1e-4, v / 100));
    let at = 0, n = 0;
    for (const c of state.clips || []) {
      const len = (c.end - c.start) / sp, a = (state.assets || []).find(x => x.id === c.asset);
      if (c.asset !== 'blank' && a && (a.hasAudio || a.kind === 'audio') && !c.muted && n < 40) { n++; const speech = lines.some(l => (!l.asset || l.asset === c.asset) && (l.start ?? 0) < c.end && (l.end ?? (l.start ?? 0) + 1) > c.start); /* transcript lines are times in their source file */ await place(c.asset, c.start, c.end - c.start, at, db(c.volume ?? 100), (speech ? 'speech' : 'clip sound') + ' (' + (a.name || 'clip') + ')', speech ? 'speech' : 'ambient'); }
      at += len;
    }
    for (const t of (state.audioClips || []).filter(t => !t.muted).slice(0, 40)) {
      const kind = t.role === 'music' ? 'music' : t.role === 'voice' ? 'speech' : 'sfx', vol = kind === 'music' ? (state.audio?.music ?? 20) * (t.volume ?? 100) / 100 : kind === 'speech' ? (state.audio?.voice ?? 100) * (t.volume ?? 100) / 100 : t.volume ?? 100;
      await place(t.asset, t.sourceIn || 0, (t.end - t.start) / (kind === 'sfx' ? 1 : 1), (t.start || 0) / sp, db(vol), kind + ' ' + (t.name || t.id) + ' (' + t.id + ')', kind);
    }
    if (state.music?.asset) await place(state.music.asset, state.music.sourceIn || 0, duration, (state.music.start || 0) / sp, db((state.audio?.music ?? 20) * (state.music.volume ?? 100) / 100), 'music ' + (state.music.name || ''), 'music');
    if (state.voiceover?.asset) await place(state.voiceover.asset, state.voiceover.sourceIn || 0, duration, (state.voiceover.start || 0) / sp, 0, 'voiceover', 'speech');
    const clash = A.clashes(sources, duration);
    // 0.22: how busy the sound effects are, and the longest stretch without one (a hole is over 5 s in a short video)
    let fx = null; { const ts = (state.audioClips || []).filter(t => !t.muted && t.role !== 'music' && t.role !== 'voice').map(t => (t.start || 0) / sp).sort((a, b) => a - b);
      if (ts.length && duration > 0) { let gap = [0, ts[0]]; for (let i = 0; i < ts.length; i++) { const to = i + 1 < ts.length ? ts[i + 1] : duration; if (to - ts[i] > gap[1] - gap[0]) gap = [ts[i], to]; } const per = r2(ts.length / duration * 10);
        fx = { count: ts.length, per_10_seconds: per, first_at: r2(ts[0]), longest_gap: [r2(gap[0]), r2(gap[1])], note: per > 9 ? 'Busy: over 9 effects per 10 s under voice or music tires the ear.' : gap[1] - gap[0] > 5 && duration <= 90 ? 'There is a stretch of ' + r2(gap[1] - gap[0]) + ' s with no effect.' : 'Effect density is in the usual range (3 to 9 per 10 s with voice or music).' }; } }
    const verdict = loud.integrated == null ? 'The mix is silent.' : Math.abs(loud.integrated - target) <= 1 ? 'Loudness is on target.' : loud.integrated < target ? 'The mix is ' + Math.round((target - loud.integrated) * 10) / 10 + ' LU quieter than the target: raise it.' : 'The mix is ' + Math.round((loud.integrated - target) * 10) / 10 + ' LU louder than the target: platforms will turn it down.';
    return {
      project: name, seconds: r2(duration), integrated_lufs: loud.integrated, target_lufs: target, true_peak_dbtp: loud.true_peak, loudness_range_lu: loud.range, verdict,
      loudness_every_half_second: loud.short_term.map(([t, v]) => v), clipping: clips.slice(0, 30), true_peak_risk: loud.true_peak != null && loud.true_peak > -1 ? 'The true peak is above -1 dBTP; it may distort after upload.' : undefined,
      silent_gaps: gaps.slice(0, 40), clashes: clash.slice(0, 40), sources_checked: sources.length, ...(fx ? { effects: fx } : {}),
      how: 'The mix is rendered as audio with the export settings. loudness_every_half_second is momentary LUFS (0.4 s window) from 0 s, null where silent. Clashes compare each sound placed on its own at its volume, so music lowered under voice (ducking) and level balancing are not included there; music only counts when it is within 6 dB of the speech. Clip sound counts as speech only where the transcript has words' + (lines.length ? '.' : ' (this project has no transcript yet: get_transcript with generate true).'),
      ...(clash.length > 40 ? { more_clashes: clash.length - 40 } : {})
    };
  }

  // ---------------------------------------------------------------- hook_check
  async function hookCheck(args, context, editor) {
    const { state, name } = await projectState(editor, args.project_id), sp = Number(state.speed) || 1;
    const clips = state.clips || [], duration = clips.reduce((n, c) => n + c.end - c.start, 0) / sp;
    let firstCut = null; if (clips.length > 1) firstCut = (clips[0].end - clips[0].start) / sp;
    // motion in the first 0.5 s of the picture
    let motion = null; const first = clips[0], fa = first && first.asset !== 'blank' ? (state.assets || []).find(a => a.id === first.asset) : null;
    if (firstCut != null && firstCut < 0.5) motion = 99; // a cut inside the first half second changes the whole picture
    else if (fa && fa.kind === 'video') { const f = assetPath(fa.id); if (f) { const fr = await greyFrames(f, 20, { start: first.start, seconds: Math.min(0.5 * sp, first.end - first.start) + 0.05 }); const s = A.pictureSeries(fr, SW, SH, 20); motion = s.motion.length > 1 ? A.median(s.motion.slice(1)) : 0; } }
    else if (fa && fa.kind === 'image') motion = 0;
    /* 0.21: an effect that moves the picture in the first half second (a punch-in, a zoom, a shake) is motion too, and so are
       position keyframes on the first clip; the footage alone used to be measured, so an opening on a still always failed */
    let moved = null; { const fx = (state.zooms || []).find(z => (+z.start || 0) / sp < 0.45 && (+z.end || 0) / sp > 0.05); const kf = first && Object.values(first.keyframes || {}).some(k => k && k.length > 1);
      if (fx) moved = String(fx.mode === 'fx' ? fx.fx : fx.mode || 'zoom'); else if (kf) moved = 'keyframes';
      if (moved && motion != null && motion < 4) motion = /slow/i.test(moved) ? Math.max(motion, 3) : Math.max(motion, 5); }
    // text: text layers, and captions when they are on
    const texts = []; for (const e of state.elements || []) { const anim = e.animation && e.animation !== 'none' ? 0.5 / Math.max(0.25, +e.animationSpeed || 1) : 0, st = ((+e.start || 0) / sp) + anim, en = (+e.end || 0) / sp, words = String(e.text || e.title || e.label || '').trim(); if (st <= 2 && en - st >= 0.8 && words) texts.push({ at: st, words }); }
    if (state.captions) { let at = 0; for (const c of clips) { for (const l of state.transcript || []) { if (l.asset && l.asset !== c.asset) continue; if (!(l.end > c.start && l.start < c.end) || !String(l.text || '').trim()) continue; const st = at + Math.max(0, l.start - c.start) / sp; if (st <= 2) texts.push({ at: st, words: 'caption: ' + String(l.text).trim() }); } at += (c.end - c.start) / sp; if (at > 2) break; } }
    texts.sort((a, b) => a.at - b.at);
    const textAt = texts.length ? texts[0].at : null;
    // sound in the first second of the mix
    let soundDb = null; try { const f = await mixOf(state), x = await levelsOf(f, { seconds: 1 }); let p = 0; for (const v of x) p = Math.max(p, Math.abs(v)); soundDb = 20 * Math.log10(Math.max(1e-6, p)); } catch (e) { soundDb = null; }
    const v = A.hookVerdict({ motion, textAt, textLayers: texts.filter(t => t.at <= 0.5).map(t => t.words.slice(0, 60)), firstCut, soundDb, duration, moved });
    return { project: name, ...v, how: 'Motion is the average change between frames of the first shot (0 to 255; 4 or more passes, 2 to 4 is slight). Text is checked from the text layers and captions in the project (on screen at least 0.8 s, counted from the end of an entry animation, taken as 0.5 s), not by reading the picture: size and contrast are not checked, so look with get_frames. Sound is the loudest moment of the rendered mix in the first second.' };
  }

  // ---------------------------------------------------------------- render results (called from main.cjs)
  async function measureRender(file) {
    const st = await fsp.stat(file), out = { size_mb: Math.round(st.size / 1048576 * 10) / 10 };
    try { const i = await info(file); if (i.audio) { const l = await ebur(file); Object.assign(out, { loudness_lufs: l.integrated, true_peak_dbtp: l.true_peak, ...(l.integrated != null && Math.abs(l.integrated + 14) > 2 ? { loudness_note: 'Platforms play at about -14 LUFS.' } : {}) }); } else out.sound = 'none'; }
    catch (e) { out.loudness = 'could not be measured'; }
    return out;
  }

  const handlers = {
    find_moments: findMoments, get_source_frames: getSourceFrames, get_folder_frames: getFolderFrames, find_people: findPeople, describe_sound: describeSound,
    search_sounds: searchSounds, mix_report: mixReport, hook_check: hookCheck
  };
  return { handlers, ipc: {}, measureRender };
};
