'use strict';
// Round 4, Phase J: the Styles studio in the main process. One job model, two routes:
//   assistant  an MCP assistant (Claude Desktop, Claude Code, Codex, Antigravity) plans the film, adds the
//              pictures and answers review notes through the connector tools below
//   api        the app asks the AI service chosen in Settings (Anthropic, OpenAI or Google) for the plan
//   local      no AI: each sentence of the pasted script becomes a shot
// The film itself is always laid out, animated, voiced (macOS voice or the person's recording) and rendered
// on this computer.
const fs = require('node:fs'), fsp = require('node:fs/promises'), path = require('node:path'), crypto = require('node:crypto'), { execFile } = require('node:child_process');
const { createPacks } = require('./packs.cjs'), { createJobs } = require('./jobs.cjs'), { createRenderer } = require('./render.cjs'), { preparePicture } = require('./cutout.cjs');

function createStylesHost({ brandLook = null, brandKit = null, seeingBin = null, director = null, reels = null, eleven = null, writer = null, dir, devDir = null, feed, pins, liftBin: appLift, BrowserWindow, ffmpeg, fontsDir, sharp, speechWords, tts = () => null, aiAdapter, register, editor, allowed, notify = () => { }, log = () => { }, fetch }) {
  const packs = createPacks({ dir, devDir, feed, pins, fetch, log }), jobs = createJobs({ dir }), renderer = createRenderer({ BrowserWindow, ffmpeg, fontsDir, stylesDir: dir, log });
  let previewing = Promise.resolve();
  let busy = null; // one render or plan at a time: { jobId, stage, controller }
  const send = (jobId, data) => notify({ jobId, ...data });
  /* 0.19: the film settings that change every frame */
  const settingsKey = (job, version) => hashOf([version, job.answers.shape, job.answers.look, job.answers.captions, job.answers.narration, job.answers.voice, job.answers.voice_engine === 'elevenlabs' ? 'el:' + job.answers.voice_id : '', job.answers.voice_file, job.answers.music_file, job.voiceRate || null, job.seed]);
  /* a frame as a fixed string: empty fields and key order do not count as a change */
  const canon = o => JSON.stringify(o, (k, x) => x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().filter(key => !(x[key] === '' || x[key] == null || (Array.isArray(x[key]) && !x[key].length))).map(key => [key, x[key]])) : x);
  const style0 = job => String(job.styleDef?.name || job.style || '').slice(0, 40);
  /* 0.19: a plan made before the style had pictures and frame types gets them once, so its storyboard is not text only */
  async function dressOld(job) {
    try {
      const shots = job.plan?.shots; if (!shots?.length || job.plan.dressed || job.state === 'rendering' || shots.some(s => s.layout || s.icon)) return job;
      const p = await packs.get(job.style); if (!p?.style.layouts?.length) return job;
      job.plan.shots = jobs.dress(shots, p.style); job.plan.dressed = true; await jobs.write(job);
    } catch (e) { log('style, older plan: ' + e.message); }
    return job;
  }
  /* 0.20: Animated reels ship with the app (src/reels); every other style is a downloaded pack */
  const styleText = p => p.builtin && reels ? reels.instructions(p.style.id) : fsp.readFile(path.join(p.dir, 'STYLE.md'), 'utf8');
  /* 0.20: the Director's brief (src/knowledge) comes first in every plan and scene, with this person's taste and the preset for the kind of film */
  const kindOf = st => st?.category === 'Motion graphics' ? String(st.group || 'promo').toLowerCase().replace(/\s+/g, '-') : 'reel';
  const guide = (step, st, projectId = '') => { try { return director ? director.brief({ step, kind: kindOf(st), project_id: projectId, max: 14000 }) + '\n\n' : ''; } catch { return ''; } };
  async function pack(id) { if (reels?.is(id)) return reels.get(id); const p = await packs.get(id); if (!p) throw Error('The style "' + id + '" is not downloaded yet. Download it in Edit styles first.'); return p; }
  async function styleOf(job) { return (await pack(job.style)).style; }
  const shotsOf = job => job.plan?.shots || [];
  async function stepLog(job, text) { job.log = [...(job.log || []).slice(-60), { at: new Date().toISOString(), text }]; }

  // ---- voice ----
  const run = (bin, args, timeout = 120000) => new Promise((resolve, reject) => execFile(bin, args, { timeout }, (e, so, se) => e ? reject(Object.assign(e, { stderr: String(se) })) : resolve(String(so))));
  /* 0.19: macOS joke voices sing or drawl (a 30 s script took 80 s in "Bad News"), so they are not offered */
  const NOVELTY = /^(Albert|Bad News|Bahh|Bells|Boing|Bubbles|Cellos|Deranged|Good News|Hysterical|Jester|Junior|Organ|Pipe Organ|Princess|Superstar|Trinoids|Whisper|Wobble|Zarvox)$/i;
  /* words a minute that make the script fit the asked length: natural (175) when it fits, at most 215 */
  const sayRate = job => { const words = shotsOf(job).map(s => s.line).join(' ').split(/\s+/).filter(Boolean).length, room = Math.max(4, job.answers.length - shotsOf(job).length * 0.25); return Math.round(Math.max(175, Math.min(215, words / room * 60))); };
  /* 0.19.1: the list of computer voices is asked for once in ten minutes (it starts a program each time) */
  let voicesKept = null, voicesAt = 0;
  async function voices() { if (voicesKept && Date.now() - voicesAt < 600e3) return voicesKept; voicesKept = await voicesNow(); voicesAt = Date.now(); return voicesKept; }
  async function voicesNow() {
    // 0.15.5: other systems use the same computer voices as Generate voiceover in the editor (Windows speech)
    if (process.platform !== 'darwin') { try { const t = tts(); return t ? (await t.voices()).filter(v => /^(en|hi)-/i.test(v.lang)).map(v => ({ name: v.name, lang: v.lang.replace('-', '_') })) : []; } catch { return []; } }
    try { return (await run('/usr/bin/say', ['-v', '?'], 15000)).split('\n').map(l => /^(.+?)\s{2,}([a-z]{2}_[A-Z]{2,3})\s+#/.exec(l)).filter(Boolean).map(m => ({ name: m[1].trim(), lang: m[2] })).filter(v => /^(en|hi)_/.test(v.lang) && !NOVELTY.test(v.name)); } catch { return []; }
  }
  /* 0.19: the computer voice is made one line (one frame) at a time and each line is kept, so changing one line records
     that line alone; the lines are joined on frame boundaries, so every later frame keeps its own timing and file.
     The speaking rate is fixed on the first build (job.voiceRate) and kept until "Rebuild everything". */
  const hashOf = x => crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex').slice(0, 12);
  async function speakLine(job, line, rate, wav) {
    const a = job.answers;
    if (a.voice_engine === 'elevenlabs') {
      if (!eleven) throw Error('ElevenLabs is not available here.');
      if (!(await eleven.ready())) throw Error('Connect ElevenLabs in Settings > AI and tools, or choose the voice on this computer.');
      const mp3 = wav.replace(/\.wav$/, '.mp3'); await fsp.writeFile(mp3, await eleven.speech({ text: line.slice(0, 5000), voiceId: a.voice_id, language: /[\u0900-\u097F]/.test(line) ? 'hi' : 'en' }));
      try { await require('./render.cjs').ff(ffmpeg, ['-i', mp3, '-ar', '48000', '-ac', '2', wav]); } finally { await fsp.unlink(mp3).catch(() => { }); }
      return;
    }
    if (process.platform !== 'darwin') {
      const t = tts(); if (!t) throw Error('The computer voice is not ready yet. Try again in a moment.');
      const list = await t.voices(), v = list.find(x => x.name === a.voice) || list.find(x => /^en-IN/i.test(x.lang)) || list.find(x => /^en-/i.test(x.lang)) || list[0];
      if (!v) throw Error('This computer has no speaking voices installed. Choose "My recording" or "No narration".');
      const m4a = await t.speak({ text: line.slice(0, 5000), voice: v.name, rate });
      try { await require('./render.cjs').ff(ffmpeg, ['-i', m4a, '-ar', '48000', '-ac', '2', wav]); } finally { await fsp.unlink(m4a).catch(() => { }); }
      return;
    }
    const base = wav.replace(/\.wav$/, ''), txt = base + '.txt', aiff = base + '.aiff'; await fsp.writeFile(txt, line);
    try { await run('/usr/bin/say', [...(a.voice && !NOVELTY.test(a.voice) ? ['-v', a.voice] : []), '-r', String(rate), '-o', aiff, '-f', txt]); await require('./render.cjs').ff(ffmpeg, ['-i', aiff, '-ar', '48000', '-ac', '2', wav]); }
    finally { await fsp.unlink(aiff).catch(() => { }); await fsp.unlink(txt).catch(() => { }); }
  }
  async function makeVoice(job, folder, fps = 30) {
    const a = job.answers, shots = shotsOf(job);
    const vdir = path.join(folder, 'voice'); await fsp.mkdir(vdir, { recursive: true });
    if (a.narration === 'mac') {
      const rate = job.voiceRate = job.voiceRate || sayRate(job), segs = []; let t = 0;
      for (const s of shots) {
        const key = hashOf(a.voice_engine === 'elevenlabs' ? ['elevenlabs', a.voice_id, s.line] : [process.platform, a.voice, rate, s.line]), wav = path.join(vdir, 'line-' + key + '.wav'), wf = path.join(vdir, 'line-' + key + '.json');
        let words = null; try { words = JSON.parse(await fsp.readFile(wf, 'utf8')); } catch { }
        if (!words || !fs.existsSync(wav)) { await speakLine(job, s.line, rate, wav); words = await speechWords(wav).catch(() => []); await fsp.writeFile(wf, JSON.stringify(words)); }
        // a short pause after each line, then up to the next whole frame; at least 1.2 s a frame
        const len = await voiceLength(wav), d = Math.max(Math.ceil(1.2 * fps), Math.ceil((len + 0.2) * fps)) / fps;
        segs.push({ id: s.id, wav, key, start: +t.toFixed(4), end: +(t + d).toFixed(4), d, words: words.map(w => ({ text: w.text, start: +(t + w.start).toFixed(3), end: +(t + w.end).toFixed(3) })) }); t += d;
      }
      const vkey = hashOf(segs.map(x => [x.key, x.d])), wav = path.join(vdir, 'voice-' + vkey + '.wav');
      if (!fs.existsSync(wav)) {
        const inputs = [], parts = []; segs.forEach((x, k) => { inputs.push('-i', x.wav); parts.push(`[${k}:a]aresample=48000,aformat=channel_layouts=stereo,apad,atrim=0:${x.d.toFixed(4)},asetpts=N/SR/TB[a${k}]`); });
        await require('./render.cjs').ff(ffmpeg, [...inputs, '-filter_complex', parts.join(';') + ';' + segs.map((x, k) => `[a${k}]`).join('') + `concat=n=${segs.length}:v=0:a=1[out]`, '-map', '[out]', '-ar', '48000', '-ac', '2', wav + '.part.wav']);
        await fsp.rename(wav + '.part.wav', wav);
      }
      return { wav, key: vkey, segments: segs, words: segs.flatMap(x => x.words) };
    }
    if (a.narration === 'file') {
      if (!a.voice_file || !fs.existsSync(a.voice_file)) throw Error('Choose the recording again: the file is not there.');
      const st = fs.statSync(a.voice_file), key = hashOf([a.voice_file, st.size, st.mtimeMs]), wav = path.join(vdir, 'voice-' + key + '.wav'), wf = path.join(vdir, 'words-' + key + '.json');
      if (fs.existsSync(wav) && fs.existsSync(wf)) return { wav, key, words: JSON.parse(await fsp.readFile(wf, 'utf8')) };
      await require('./render.cjs').ff(ffmpeg, ['-i', a.voice_file, '-vn', '-ar', '48000', '-ac', '2', wav]);
      const words = await speechWords(wav); await fsp.writeFile(wf, JSON.stringify(words));
      return { wav, key, words };
    }
    return { wav: null, key: 'none', words: [] };
  }
  async function voiceLength(wav) { if (!wav) return 0; const p = require('../engines/probe.cjs'); try { const r = await p.probe(ffmpeg, wav); return +(r?.format?.duration ?? r?.duration) || 0; } catch { return 0; } }

  // ---- plan with an API key ----
  const PLAN_SCHEMA = { type: 'object', properties: { title: { type: 'string' }, look: { type: 'string' }, shots: { type: 'array', items: { type: 'object', properties: { id: { type: 'string' }, line: { type: 'string' }, word: { type: 'string' }, headline: { type: 'string' }, visual: { type: 'string' }, paper: { type: 'string' }, accent: { type: 'string' }, seconds: { type: 'number' }, layout: { type: 'string' }, icon: { type: 'string' }, stat: { type: 'string' }, items: { type: 'array', items: { type: 'string' } }, icons: { type: 'array', items: { type: 'string' } }, values: { type: 'array', items: { type: 'number' } }, images: { type: 'array', items: { type: 'object', properties: { image_id: { type: 'string' }, role: { type: 'string' }, kind: { type: 'string' } } } } }, required: ['line', 'word'] } }, replies: { type: 'array', items: { type: 'object', properties: { note_id: { type: 'string' }, reply: { type: 'string' } } } } }, required: ['shots'] };
  // 0.17 (5.4): each style keeps a small lessons file; accepted corrections go to the AI with every later storyboard
  const lessonFile = id => path.join(dir, 'lessons', String(id).replace(/[^a-z0-9-]/gi, '') + '.json');
  async function lessons(id) { try { const l = JSON.parse(await fsp.readFile(lessonFile(id), 'utf8')); return Array.isArray(l) ? l.filter(x => typeof x === 'string').slice(0, 40) : []; } catch { return []; } }
  async function saveLessons(id, list) {
    if (!Array.isArray(list)) throw Error('Lessons must be a list.');
    const clean = [...new Set(list.map(x => String(x || '').replace(/\s+/g, ' ').trim().slice(0, 200)).filter(Boolean))].slice(0, 40);
    await fsp.mkdir(path.dirname(lessonFile(id)), { recursive: true }); await fsp.writeFile(lessonFile(id), JSON.stringify(clean, null, 1)); return clean;
  }
  const lessonText = async id => { const l = await lessons(id); return l.length ? '\n\nLessons from this person\'s earlier corrections. Follow every one:\n' + l.map(x => '- ' + x).join('\n') : ''; };
  /* 0.19: a revision whose comments are all about single frames sends only those frames (and the film's lines in
     brief), and the AI sends back only what it changed; the rest of the plan is kept as it is. */
  const PART_SCHEMA = { ...PLAN_SCHEMA, properties: { ...PLAN_SCHEMA.properties, shots: { ...PLAN_SCHEMA.properties.shots, items: { ...PLAN_SCHEMA.properties.shots.items, properties: { ...PLAN_SCHEMA.properties.shots.items.properties, remove: { type: 'boolean', description: 'true to remove this frame, only when a comment asks for it' } } } } } };
  function mergeShots(old, back, removable) {
    const known = new Set(old.map(s => s.id)), byId = new Map(), after = new Map(); let prev = null, lead = [];
    for (const s of back || []) { if (!s || typeof s !== 'object') continue; if (s.id && known.has(s.id)) { byId.set(s.id, s); prev = s.id; } else { const { id, remove, ...n } = s; if (prev) after.set(prev, [...(after.get(prev) || []), n]); else lead.push(n); } }
    const out = [];
    for (const s of old) {
      const r = byId.get(s.id); if (lead.length && r) { out.push(...lead); lead = []; }
      if (r?.remove) { if (!removable.has(s.id)) out.push(s); out.push(...(after.get(s.id) || [])); continue; }
      const { remove, ...rest } = r || {}; out.push(r ? { ...s, ...rest, id: s.id } : s); out.push(...(after.get(s.id) || []));
    }
    return [...lead, ...out];
  }
  const COLOURS = { grey: [128, 128, 128], gray: [128, 128, 128], blue: [60, 90, 200], navy: [30, 40, 110], beige: [215, 200, 175], tan: [210, 180, 140], sand: [214, 200, 160], cream: [240, 228, 200], white: [245, 245, 240], yellow: [235, 190, 60], gold: [220, 180, 60], green: [120, 170, 110], sage: [190, 205, 180], orange: [235, 140, 80], peach: [240, 170, 130], red: [200, 50, 45], brown: [150, 100, 70], pink: [235, 150, 170] };
  const nearest = (word, list) => { const c = COLOURS[String(word).toLowerCase()]; if (!c || !list?.length) return null; const rgb = h => [1, 3, 5].map(k => parseInt(h.slice(k, k + 2), 16)); return list.slice().sort((x, y) => { const d = h => rgb(h).reduce((n, v, k) => n + (v - c[k]) ** 2, 0); return d(x) - d(y); })[0]; };
  function quickEdits(job, style, list) {
    const shots = (job.plan?.shots || []).map(s => ({ ...s })), done = [], replies = [], min = (style.limits?.shots || [2, 30])[0];
    for (const [id, raw] of list) {
      const s = shots.find(x => x.id === id), t = String(raw).trim(); if (!s) continue; let m, did = null;
      if (/^(please )?(delete|remove|drop|cut)( this| the)?( frame| shot| one| scene)?[.!]?$/i.test(t) && shots.length > min) { shots.splice(shots.indexOf(s), 1); did = 'Frame removed.'; }
      else if ((m = /^(?:make |change |set |use )?(?:the |a )?(?:paper|background|bg)(?: colou?r)?(?: to| into)? (\w+)(?: paper)?[.!]?$/i.exec(t) || /^(\w+) (?:paper|background)[.!]?$/i.exec(t)) && nearest(m[1], style.palette?.papers)) { s.paper = nearest(m[1], style.palette.papers); did = 'Paper changed to ' + m[1].toLowerCase() + '.'; }
      else if ((m = /^(?:make |change |set |use )?(?:the |an? )?(?:accent|highlight)(?: colou?r)?(?: to| into)? (\w+)[.!]?$/i.exec(t)) && nearest(m[1], style.palette?.accents)) { s.accent = nearest(m[1], style.palette.accents); did = 'Accent changed to ' + m[1].toLowerCase() + '.'; }
      else if (/^(?:please )?(?:remove|delete|drop|no)(?: the| this)? (?:picture|image|photo|illustration)s?[.!]?$/i.test(t) && (s.images || []).length) { s.images = []; did = 'Picture removed.'; }
      else if ((m = /^(?:change |make |set )?(?:the )?(?:cut-?out |big |main )?word(?: to| into|:)? ["“']?([^"”'.!]{1,14})["”']?[.!]?$/i.exec(t))) { s.word = m[1].trim(); did = 'Word changed to ' + s.word + '.'; }
      else if ((m = /^(?:change |replace |set )?(?:the )?(?:line|narration|voice ?over)(?: to| with|:) ["“](.{3,220})["”]$/i.exec(t))) { s.line = m[1].trim(); did = 'Line changed.'; }
      if (did) { done.push(id); replies.push('Frame ' + (job.plan.shots.indexOf(job.plan.shots.find(x => x.id === id)) + 1) + ': ' + did); }
    }
    if (!done.length) return { done, replies, plan: job.plan };
    try { return { done, replies, plan: jobs.checkPlan({ ...job.plan, shots }, job, style) }; } catch { return { done: [], replies: [], plan: job.plan }; }
  }
  async function planWithApi(job, style, signal, notes) {
    const a = aiAdapter(); const md = await styleText(await pack(job.style));
    const ans = job.answers, shots = Math.min((style.limits?.shots || [2, 30])[1], Math.max(2, Math.round(ans.length / 4.2)));
    const ownPics = Object.entries(job.images || {}).map(([id, im]) => ({ image_id: id, name: im.name, kind: im.kind }));
    const part = !!(notes?.length && job.plan?.shots?.length && notes.every(n => n.target !== 'film' && n.shot && job.plan.shots.some(s => s.id === n.shot)));
    const prompt = part ? `Here are the frames of a "${style.name}" film that the person commented on, and every frame's line in brief for context. Change only what each comment asks. Call save_plan once with only the frames you changed, each one in full with its id. To add a frame, put it right after the frame it follows, without an id. To remove a frame, only when a comment asks for it, send its id with "remove": true. Answer each comment in "replies" with one sentence about what you changed.\nThe film in brief (id, line): ${JSON.stringify(job.plan.shots.map(s => [s.id, s.line]))}\nCommented frames:\n${JSON.stringify(job.plan.shots.filter(s => notes.some(n => n.shot === s.id)))}\nComments:\n${JSON.stringify(notes.map(n => ({ note_id: n.id, shot_id: n.shot, text: n.text, has_drawing: !!n.drawing })))}${ownPics.length ? '\nPictures the person gave: ' + JSON.stringify(ownPics) : ''}` : notes ? `Here is the current plan of a "${style.name}" film and the person's review notes. Change only what the notes ask for, keep every other shot exactly as it is (same id), and answer each note in "replies" with one sentence about what you changed. Call save_plan once.\nPlan:\n${JSON.stringify(job.plan)}\nShot times (seconds): ${JSON.stringify(Object.fromEntries(Object.entries(job.timing || {}).map(([k, t]) => [k, [t.start, t.end]])))}\nNotes:\n${JSON.stringify(notes.map(n => ({ note_id: n.id, time: n.time, shot_id: n.shot, about: n.target === 'film' ? 'whole film' : 'this shot', text: n.text, has_drawing: !!n.drawing })))}` : `Plan a ${ans.length}-second "${style.name}" film (${ans.look} look, ${ans.shape}).\nTopic: ${ans.topic || '(see script)'}\n${ans.script ? 'Script (use it word for word, split into shots):\n' + ans.script : `Write the narration yourself: about ${Math.round(ans.length * 2.5)} words in ${shots} shots, plain words, one idea per shot, a last line that lands. Only state facts you are sure of; no statistics, quotes or dates you cannot stand behind.`}\nPapers: ${style.palette.papers.join(', ')}. Accents: ${style.palette.accents.join(', ')}.${(style.layouts || []).length ? '\nGive every shot a "layout" (' + style.layouts.join(', ') + ') and, unless it has a picture, an "icon" from the list in the style guide. Vary the layouts; use stat, list, chart and versus wherever the line has a number, a list, a trend or two sides.' : ''}\n${ownPics.length ? 'The person gave these pictures. Use each one as the hero image of the shot it fits best ("images": [{"image_id": "...", "role": "hero"}]), and leave "images" out of the other shots: ' + JSON.stringify(ownPics) : 'There are no pictures yet, so leave "images" out.'} Call save_plan once with the whole plan.`;
    const tools = [{ name: 'save_plan', description: part ? 'Saves the frames you changed.' : 'Saves the plan of the film.', inputSchema: part ? PART_SCHEMA : PLAN_SCHEMA }];
    const removable = new Set((notes || []).filter(n => /\b(remove|delete|drop|cut|get rid of)\b/i.test(n.text)).map(n => n.shot));
    /* 0.20 (prompting review): role first, the house brief, the style and its lessons in their own tags, the way to answer last */
    const lessons = await lessonText(job.style);
    const convo = a.client.start({ system: 'You plan short films inside the Video Catter app, as their director and scriptwriter.\n\n' + guide('plan', style, job.id) + '<style_instructions>\n' + md.trim() + '\n</style_instructions>' + (lessons.trim() ? '\n\n<style_lessons>\n' + lessons.trim() + '\n</style_lessons>' : '') + '\n\nAnswer only by calling save_plan, once, with the whole plan.', tools, prompt, signal });
    let results = null;
    for (let turn = 0; turn < 4; turn++) {
      const r = await convo.next(results);
      const call = r.calls.find(c => c.name === 'save_plan');
      if (call) { try { const args = part ? { title: job.plan.title, look: job.plan.look, ...(call.args || {}), shots: mergeShots(job.plan.shots, call.args?.shots, removable) } : call.args; return { plan: jobs.checkPlan(args, job, style), partial: part, replies: Array.isArray(call.args?.replies) ? call.args.replies : [], usage: r.usage, service: a.service.company, model: a.model }; } catch (e) { results = [{ id: call.id, name: call.name, text: 'The plan was not saved: ' + e.message + ' Fix it and call save_plan again.', isError: true }]; continue; } }
      if (r.stop === 'refused') throw Error(a.service.company + ' declined to plan this film. Try a different topic or wording.');
      results = r.calls.map(c => ({ id: c.id, name: c.name, text: 'Only save_plan is available.', isError: true }));
      if (!results.length) throw Error(a.service.company + ' answered without a plan. Try again.');
    }
    throw Error('The plan could not be made. Try again.');
  }

  /* 0.20: Animated reels. The film is one scene written for it from the style's description and the storyboard, by
     the person's AI (API) or assistant. It is written once and reads its words and times from the storyboard, so a
     changed line or new voice timing needs no new scene; a different set of frames does. A scene that fails when it
     is loaded goes back to the writer once, with what went wrong. */
  const sceneRuns = new Map();
  const sceneKey = job => hashOf([job.style, shotsOf(job).map(s => s.id)]);
  async function askScene(job, prompt, signal) {
    if (job.answers.ai === 'api') {
      const a = aiAdapter(), convo = a.client.start({ system: 'You write one animated scene as HTML, CSS and JavaScript for the Video Catter app. Answer only by calling save_scene.', tools: [{ name: 'save_scene', description: 'Saves the scene.', inputSchema: { type: 'object', properties: { scene: { type: 'string', description: 'The whole scene: <style>, <div id="root"> and <script>.' } }, required: ['scene'] } }], prompt, signal });
      const r = await convo.next(null), call = r.calls.find(c => c.name === 'save_scene');
      if (!call?.args?.scene) throw Error(a.service.company + (r.stop === 'refused' ? ' declined to draw this film.' : ' answered without a scene. Try again.'));
      return { text: call.args.scene, by: a.service.company + ' (' + a.model + ')' };
    }
    if (!writer?.ask) throw Error('Set up an assistant in Settings > AI and tools first.');
    const r = await writer.ask('scene-' + job.id.replace(/[^\w-]/g, '').slice(-24) + '-' + crypto.randomBytes(2).toString('hex'), prompt);
    return { text: r.text, by: r.service + (r.model ? ' (' + r.model + ')' : '') };
  }
  // 0.20 (phase 2): the checks before a film is shown (src/engines/film-checks.cjs, knowledge/checks.md). Sound that is
  // too loud or too quiet is levelled at once (no AI, nothing lost); text problems in a drawn scene are listed with a way
  // to draw the scene again, which the person starts (it uses their AI).
  async function checkJob(job, p, timing, file, voice, { cancelled = () => false } = {}) {
    const FC = require('../engines/film-checks.cjs'), a = job.answers, speech = a.narration !== 'none';
    const vertical = (() => { const f = require('./frame.cjs').frame(a.shape); return f.H > f.W; })();
    let text = null; if (p.style.scene) text = await renderer.measureText({ job, timing, pack: p, cancelled }).catch(e => { log('styles checks text: ' + e.message); return null; });
    const beats = job.plan.shots.map(s => ({ start: timing[s.id]?.start || 0, end: timing[s.id]?.end || 0, text: s.headline || s.word || '' })).filter(b => b.text);
    const words = speech && voice?.words?.length ? { planned: job.plan.shots.flatMap(s => String(s.line || '').split(/\s+/)), heard: voice.words.map(w => w.text) } : null;
    // variety: one small grey picture per shot; a shot that differs little from the one before counts as "the same"
    let looks = null; try { if (sharp) { const tiny = async f => { const { data } = await sharp(f).resize(16, 16, { fit: 'fill' }).greyscale().raw().toBuffer({ resolveWithObject: true }); return data; }; const list = []; for (const s of job.plan.shots) { const f = path.join(jobs.folder(job.id), 'shots', s.id + '-' + job.lastRender?.keys?.[s.id] + '.jpg'); if (!fs.existsSync(f)) { list.length = 0; break; } list.push({ t: timing[s.id]?.start || 0, px: await tiny(f) }); } if (list.length >= 3) looks = list.map((x, i) => ({ t: x.t, same: i > 0 && x.px.reduce((n, v, k) => n + Math.abs(v - list[i - 1].px[k]), 0) / x.px.length < 8 })); } } catch (e) { log('styles checks variety: ' + e.message); }
    // rights: the app's own sounds, the person's music file, the voice, and the pictures (made with their account or their own)
    const rights = [...(job.lastRender?.cues || []).slice(0, 1).map(() => ({ name: 'Video Catter sounds', kind: 'sound', source: 'app' })), ...(a.music_file ? [{ name: path.basename(a.music_file), kind: 'music', source: 'own' }] : []), ...(speech ? [{ name: 'Narration', kind: 'voice', source: a.voice_file ? 'own' : a.voice_engine === 'elevenlabs' ? 'generated' : 'app' }] : []), ...Object.values(job.images || {}).map(im => ({ name: String(im.name || 'Picture').slice(0, 80), kind: 'picture', source: im.credit ? 'generated' : 'own' }))]; /* a picture made with the person's picture service carries its credit */
    const opts = { kind: vertical ? 'reel' : 'other', text, beats, words, hasSpeech: speech, captions: !!(a.captions && speech), looks, rights };
    let report = await FC.checkFilm({ ffmpeg, file, cancelled, seeingBin, ...opts }), fixed = [];
    if (report.checks.some(c => c.id === 'loudness' && c.status === 'fail')) {
      const tmp = file.replace(/\.mp4$/, '.level.mp4');
      try {
        // the levelled copy replaces the film only when it passes; otherwise the film stays as it was and the check says so
        await FC.levelLoudness({ ffmpeg, file, out: tmp, cancelled }); const before = report.checks.find(c => c.id === 'loudness').detail, after = await FC.checkFilm({ ffmpeg, file: tmp, cancelled, seeingBin, ...opts, faces: report.facesMeasured || undefined });
        if (after.checks.find(c => c.id === 'loudness')?.status === 'pass') { await fsp.rename(tmp, file); report = after; fixed.push('Sound levelled to -14 LUFS (it was ' + before.replace(/^Measured /, '').replace(/;.*$/, '') + ').'); }
        else { await fsp.unlink(tmp).catch(() => { }); const c = report.checks.find(x => x.id === 'loudness'); c.detail += ' Levelling did not reach the target either.'; }
      }
      catch (e) { await fsp.unlink(tmp).catch(() => { }); log('styles checks level: ' + e.message); }
    }
    report.fixed = fixed; report.canRedraw = !!p.style.scene && report.checks.some(c => c.fixable === 'scene' && c.status === 'fail');
    return report;
  }
  /* 0.20 (phase 5): the song under a scene film: its tempo, beats and downbeats (kept beside the film), for the scene
     (VideoScene.data.music) and for cutting shots on downbeats when there is no narration to time them */
  async function musicOf(job) {
    const f = job.answers.music_file; if (!f || !fs.existsSync(f)) { job.music = null; return null; }
    const st = await fsp.stat(f), key = hashOf([f, st.size, st.mtimeMs]), cache = path.join(jobs.folder(job.id), 'music-beats.json');
    try { const c = JSON.parse(await fsp.readFile(cache, 'utf8')); if (c.key === key) return (job.music = c); } catch { }
    let b = null; try { b = await require('../engines/beats.cjs').detect(ffmpeg, f); } catch (e) { log('styles music beats: ' + e.message); }
    const m = { key, bpm: b?.bpm || null, beats: (b?.beats || []).slice(0, 2000), downbeats: (b?.downbeats || []).slice(0, 600) };
    await fsp.writeFile(cache, JSON.stringify(m)).catch(() => { }); return (job.music = m);
  }
  function onDownbeats(job, timing) {
    const d = job.music?.downbeats; if (!d?.length || job.answers.narration !== 'none') return timing;
    const shots = shotsOf(job), out = { ...timing }; let prev = 0;
    shots.forEach((s, i) => { const t = timing[s.id]; if (!t) return; let end = t.end; if (i < shots.length - 1) { const near = d.filter(x => x > prev + 0.8 && Math.abs(x - t.end) <= 0.7).sort((a, b) => Math.abs(a - t.end) - Math.abs(b - t.end))[0]; if (near != null) end = near; } const shift = s => +(s - t.start + prev).toFixed(3); out[s.id] = { ...t, start: +prev.toFixed(3), end: +end.toFixed(3), wordAt: Math.min(end, shift(t.wordAt)), words: (t.words || []).map(w => ({ ...w, start: shift(w.start), end: shift(w.end) })), stillAt: t.stillAt != null ? Math.min(end - 0.05, shift(t.stillAt)) : undefined }; prev = end; });
    return out;
  }
  async function ensureScene(job, p, timing, { signal, force = false, note = '' } = {}) {
    if (job.answers.brand && brandKit) job.brandKit = brandKit.forScene(); else if (job.answers.brand_look && brandLook) job.brandKit = brandLook(job.answers.brand_look); /* 0.20: the person's brand, or a brand look */
    if (!p.style.scene) return job;
    const key = sceneKey(job), folder = jobs.folder(job.id);
    if (!force && job.scene?.key === key && job.scene.file && fs.existsSync(job.scene.file)) return job;
    if (sceneRuns.has(job.id)) { await sceneRuns.get(job.id); return Object.assign(job, { scene: (await jobs.read(job.id)).scene }); }
    const run = (async () => {
      const { cleanScene } = require('../reels/library.cjs'), film = renderer.sceneFilm(job, timing, '');
      job.progress = { stage: 'scene' }; send(job.id, { stage: 'scene' });
      let prompt = await reels.scenePrompt(job.style, { ...film, captions: job.answers.captions && job.answers.narration !== 'none' }, { brief: director ? (() => { try { return director.brief({ step: 'scene', kind: kindOf(p.style), project_id: job.id, max: 14000 }); } catch { return ''; } })() : '' }) + (note ? '\n\n<change_request>\nThe person asked for this change to the last scene. Keep everything else as it was.\n' + String(note).slice(0, 500) + '\n</change_request>' : ''), last = null;
      for (let turn = 0; turn < 2; turn++) {
        const r = await askScene(job, prompt, signal); let code, problem = null;
        try { code = cleanScene(r.text); } catch (e) { problem = e.message; }
        if (code) {
          const file = path.join(folder, 'scene-' + hashOf(code) + '.html'); await fsp.writeFile(file, code);
          const trial = { ...job, scene: { key, file, hash: hashOf(code) } }, t = await renderer.tryScene({ job: trial, timing, pack: p }).catch(e => ({ failed: true, errors: [e.message] }));
          last = { key, file, hash: hashOf(code), by: r.by, at: new Date().toISOString(), warnings: t.errors };
          if (!t.failed && !t.errors.length) break;
          problem = 'When the scene was loaded and moved through the film, this went wrong: ' + t.errors.join(' | ') + (t.failed ? ' Nothing was drawn.' : '');
          if (!t.failed && turn === 1) break;
        }
        await stepLog(job, 'Scene sent back to the writer: ' + String(problem).slice(0, 200));
        prompt += (code ? '\n\n<previous_scene>\n' + code.slice(0, 60000) + '\n</previous_scene>' : '') + '\n\n<problem>\n' + problem + '\n</problem>\n\nYour last answer could not be used for the reason in <problem>. Fix that, keep what worked, and answer with the whole corrected scene only.';
        if (turn === 1 && !last) throw Error('The scene could not be drawn: ' + problem);
      }
      if (!last) throw Error('The scene could not be drawn. Try again.');
      const fresh = await jobs.read(job.id); fresh.scene = last; await stepLog(fresh, 'Scene drawn by ' + last.by + (last.warnings.length ? ', with ' + last.warnings.length + ' warning(s).' : '.')); await jobs.write(fresh);
      for (const n of await fsp.readdir(folder).catch(() => [])) if (/^scene-[0-9a-f]+\.html$/.test(n) && path.join(folder, n) !== last.file) await fsp.unlink(path.join(folder, n)).catch(() => { });
      return last;
    })();
    sceneRuns.set(job.id, run);
    try { job.scene = await run; } finally { sceneRuns.delete(job.id); }
    return job;
  }

  // 0.17 (5.3): storyboard versions (v1, v2...) and which frames changed from the last one
  function keepBoard(job, next) {
    const boards = job.storyboards = Array.isArray(job.storyboards) ? job.storyboards : [];
    if (job.plan && JSON.stringify(job.plan) !== JSON.stringify(boards.at(-1)?.plan)) boards.push({ n: boards.length + 1, at: new Date().toISOString(), plan: job.plan });
    const before = new Map((job.plan?.shots || []).map(s => [s.id, JSON.stringify({ ...s, id: 0 })]));
    job.changedShots = job.plan ? next.shots.filter(s => before.get(s.id) !== JSON.stringify({ ...s, id: 0 })).map(s => s.id) : [];
    if (boards.length > 12) boards.splice(0, boards.length - 12);
  }
  async function guard(jobId, stage, fn) {
    if (busy) throw Error(busy.jobId === jobId ? 'This film is already ' + busy.stage + '.' : 'Another film is being made. Wait for it or stop it.');
    const controller = new AbortController(); busy = { jobId, stage, controller };
    try { return await fn(controller.signal, () => controller.signal.aborted); } finally { busy = null; }
  }

  // ---- the steps ----
  const api = {
    packs, jobs,
    async catalog() { const st = await packs.status(); const inst = st.installed; const local = []; for (const id of Object.keys(inst)) { try { local.push({ id, ...(await pack(id)).style }); } catch { } } return { ...st, styles: local, reels: reels ? reels.list() : [], voices: await voices(), eleven: !!(eleven && await eleven.ready().catch(() => false)), busy: busy && { jobId: busy.jobId, stage: busy.stage } }; },
    async style(id) { const p = await pack(id); return { ...p.style, instructions: guide('plan', p.style) + await styleText(p), credits: p.style.credits }; },
    /* 0.19.1: the person's ElevenLabs voices, for the generated narration */
    async elevenVoices() { if (!eleven || !(await eleven.ready())) return []; return (await eleven.voices()).map(v => ({ id: v.id, name: v.name, category: v.category || '' })); },
    async start({ style, answers, name }) {
      const p = await pack(style);
      const job = await jobs.create({ style, styleVersion: p.style.version, styleDef: p.style, answers, name });
      await stepLog(job, 'Job started (' + job.answers.ai + ').'); await jobs.write(job); send(job.id, { stage: 'created' });
      /* 0.19: pictures given with the answers join the film before the plan is written */
      for (const file of job.answers.pictures || []) { try { if (fs.existsSync(file)) await api.addImage(job.id, { file, name: path.basename(file), cutout: 'auto' }); } catch (e) { log?.('style picture skipped: ' + e.message); } }
      return (job.answers.pictures || []).length ? jobs.read(job.id) : job;
    },
    async plan(jobId) {
      const job = await jobs.read(jobId), style = await styleOf(job);
      if (job.answers.ai === 'local') { job.plan = jobs.localPlan(job, style); job.state = 'plan ready'; job.plan_approved = false; await stepLog(job, 'Plan made from the script (' + job.plan.shots.length + ' shots).'); await jobs.write(job); send(jobId, { stage: 'plan ready' }); return job; }
      if (job.answers.ai === 'api') return guard(jobId, 'planning', async signal => {
        send(jobId, { stage: 'planning' });
        const r = await planWithApi(job, style, signal);
        keepBoard(job, r.plan); job.plan = r.plan; job.state = 'plan ready'; job.plan_approved = false; await stepLog(job, `Plan written by ${r.service} (${r.model}), ${r.usage?.input || 0} + ${r.usage?.output || 0} tokens.`); await jobs.write(job); send(jobId, { stage: 'plan ready' }); return job;
      });
      job.state = 'planning'; await jobs.write(job); if (!job.plan) setTimeout(() => autoWrite(jobId).catch(() => { }), 0); return job; // the assistant writes it with save_plan
    },
    async savePlan(jobId, plan, from = 'assistant') { const job = await jobs.read(jobId), style = await styleOf(job); if (job.state === 'rendering') throw Error('Wait for the render to finish.'); const next = jobs.checkPlan(plan, job, style); keepBoard(job, next); job.plan = next; job.state = 'plan ready'; job.plan_approved = false; await stepLog(job, 'Plan saved by the ' + from + ' (' + job.plan.shots.length + ' shots).'); await jobs.write(job); send(jobId, { stage: 'plan ready' }); return job; },
    async approvePlan(jobId, approved = true) { const job = await jobs.read(jobId); if (!job.plan) throw Error('There is no plan yet.'); job.plan_approved = !!approved; job.state = approved ? 'plan approved' : 'plan ready'; await stepLog(job, approved ? 'Plan approved.' : 'Plan sent back.'); await jobs.write(job); send(jobId, { stage: job.state }); return job; },
    async addImage(jobId, { file, data, mime, name, credit, cutout = 'auto' }) {
      const job = await jobs.read(jobId), folder = path.join(jobs.folder(jobId), 'images'); await fsp.mkdir(folder, { recursive: true });
      if (Object.keys(job.images).length >= 80) throw Error('This film already has 80 pictures.');
      const id = 'img-' + (Object.keys(job.images).length + 1) + '-' + crypto.randomBytes(2).toString('hex');
      let input = file;
      if (!input) { const buf = Buffer.from(String(data || ''), 'base64'); if (buf.length < 100) throw Error('Give the picture as a file path or as base64 data.'); if (buf.length > 20e6) throw Error('That picture is larger than 20 MB.'); input = path.join(folder, id + '-upload.' + (/png/.test(mime || '') ? 'png' : /webp/.test(mime || '') ? 'webp' : 'jpg')); await fsp.writeFile(input, buf); }
      // the subject lift tool ships inside the signed app (native-bin/lift); a downloaded pack's own copy is never run
      const r = await preparePicture({ sharp, input, folder, id, mode: cutout, liftBin: appLift && fs.existsSync(appLift) ? appLift : null });
      const hash = crypto.createHash('sha256').update(await fsp.readFile(r.file)).digest('hex').slice(0, 16);
      job.images[id] = { file: r.file, name: String(name || path.basename(file || id)).slice(0, 80), credit: String(credit || '').slice(0, 300), kind: r.kind, width: r.width, height: r.height, hash };
      if (credit) job.credits = [...new Set([...(job.credits || []), String(credit).slice(0, 300)])];
      await jobs.write(job); send(jobId, { stage: 'image', image: id });
      return { image_id: id, kind: r.kind, ...(r.note ? { note: r.note } : {}) };
    },
    async setShot(jobId, shotId, changes) {
      const job = await jobs.read(jobId), style = await styleOf(job); if (!job.plan) throw Error('There is no plan yet.');
      const i = job.plan.shots.findIndex(s => s.id === shotId); if (i < 0) throw Error('There is no shot ' + shotId + ' in this film.');
      const next = { ...job.plan, shots: job.plan.shots.map((s, k) => k === i ? { ...s, ...changes, id: s.id } : s) };
      if (changes.remove === true) next.shots.splice(i, 1);
      job.plan = jobs.checkPlan(next, job, style); await jobs.write(job); send(jobId, { stage: 'shot changed', shot: shotId }); return job.plan.shots.find(s => s.id === shotId) || { removed: shotId };
    },
    async render(jobId, { only, force = false } = {}) {
      const job = await jobs.read(jobId), p = await pack(job.style);
      if (!job.plan) throw Error('There is no plan yet.');
      if (!job.plan_approved) throw Error('The plan is waiting for approval in Video Catter. Ask the person to approve it first.');
      return guard(jobId, 'rendering', async (signal, cancelled) => {
        const folder = jobs.folder(jobId), prev = job.state; job.state = 'rendering'; job.progress = { stage: 'voice' }; await jobs.write(job);
        try {
          send(jobId, { stage: 'voice' });
          const fps = p.style.engine?.fps || 30, voice = await makeVoice(job, folder, fps), length = await voiceLength(voice.wav);
          if (p.style.scene) await musicOf(job);
          if (job.answers.brand && brandKit) job.brandKit = brandKit.forScene(); else if (job.answers.brand_look && brandLook) job.brandKit = brandLook(job.answers.brand_look);
          const timing = onDownbeats(job, voice.segments ? jobs.timeSegments(job, voice.segments) : jobs.frameTimes(jobs.timeShots(job, voice.words, length), job, fps));
          if (p.style.scene) { await ensureScene(job, p, timing, { signal }); job.progress = { stage: 'render' }; }
          const r = await renderer.render({ job, timing, pack: p, voiceFile: voice.wav, musicFile: job.answers.music_file && fs.existsSync(job.answers.music_file) ? job.answers.music_file : null, folder, fps, only, force, reuse: job.lastRender, cancelled, progress: x => { job.progress = x; send(jobId, x); } });
          job.timing = timing; job.lastRender = { keys: r.keys, file: r.file || null, duration: r.duration || null, voice: voice.wav, voiceKey: voice.key, segments: voice.segments ? voice.segments.map(x => ({ id: x.id, wav: x.wav, start: x.start, end: x.end })) : null, mixKey: r.mixKey || null, cues: r.cueList || job.lastRender?.cues || [], at: new Date().toISOString(), warnings: r.warnings || [] };
          if (!only && r.file) { job.progress = { stage: 'checking' }; send(jobId, job.progress); try { job.checks = await checkJob(job, p, timing, r.file, voice, { cancelled }); await stepLog(job, 'Checked: ' + job.checks.summary + (job.checks.fixed.length ? '. Fixed: ' + job.checks.fixed.join(' ') : '') + '.'); } catch (e) { if (cancelled()) throw e; job.checks = { at: new Date().toISOString(), error: 'The checks could not run: ' + e.message, checks: [] }; } }
          job.state = only ? prev : 'review'; job.progress = null; await stepLog(job, only ? 'Rendered ' + r.rendered.length + ' shot(s).' : 'Film rendered (' + r.rendered.length + ' of ' + job.plan.shots.length + ' shots drawn again).'); await jobs.write(job);
          send(jobId, { stage: 'rendered', rendered: r.rendered });
          return { rendered: r.rendered, file: r.file || null, duration: r.duration || null, warnings: r.warnings || [], checks: job.checks || null };
        } catch (e) { job.state = prev === 'rendering' ? 'plan approved' : prev; job.progress = null; await stepLog(job, 'Render stopped: ' + e.message); await jobs.write(job); send(jobId, { stage: 'failed', error: e.message }); throw e; }
      });
    },
    // The working render becomes the next version in the review room.
    async publish(jobId, summary = '') {
      const job = await jobs.read(jobId); if (!job.lastRender?.file || !fs.existsSync(job.lastRender.file)) throw Error('Render the film first (render_film).');
      const n = job.versions.length + 1, file = path.join(jobs.folder(jobId), 'versions', 'v' + n + '.mp4'); await fsp.mkdir(path.dirname(file), { recursive: true });
      await fsp.copyFile(job.lastRender.file, file);
      const prev = job.versions.at(-1), changed = job.plan.shots.filter(s => !prev || prev.keys?.[s.id] !== job.lastRender.keys[s.id]).map(s => s.id);
      job.versions.push({ n, file, created: new Date().toISOString(), summary: String(summary).slice(0, 500), keys: job.lastRender.keys, timing: job.timing, shots: job.plan.shots.map(s => ({ id: s.id, word: s.word, line: s.line })), changed, duration: job.lastRender.duration, plan: JSON.parse(JSON.stringify(job.plan)), segments: job.lastRender.segments || null, cues: job.lastRender.cues || [], mixKey: job.lastRender.mixKey || null, settings: settingsKey(job, (await pack(job.style)).version) });
      job.state = 'review'; await stepLog(job, 'Version ' + n + ' published.'); await jobs.write(job); send(jobId, { stage: 'version', version: n }); return { version: n, changed_shots: changed };
    },
    async addNote(jobId, note) { const job = await jobs.read(jobId); if (!job.versions.length) throw Error('There is no version to review yet.'); const n = jobs.addNote(job, note); await jobs.write(job); send(jobId, { stage: 'note' }); return n; },
    async removeNote(jobId, noteId) { const job = await jobs.read(jobId); job.notes = job.notes.filter(n => n.id !== noteId || n.status !== 'open'); await jobs.write(job); return true; },
    async replyNote(jobId, noteId, text, resolved, from = 'assistant') { const job = await jobs.read(jobId), n = job.notes.find(x => x.id === noteId); if (!n) throw Error('There is no note ' + noteId + '.'); const t = String(text || '').trim().slice(0, 1000); if (!t) throw Error('Write the reply.'); n.replies.push({ from, text: t, at: new Date().toISOString() }); n.status = resolved === false ? 'open' : 'answered'; await jobs.write(job); send(jobId, { stage: 'note' }); return n; },
    // API route: the AI service reads the open notes, changes the plan and answers each note; then the
    // changed shots are rendered and published as the next version.
    async revise(jobId) {
      const job = await jobs.read(jobId), style = await styleOf(job), open = job.notes.filter(n => n.status === 'open');
      if (!open.length) throw Error('Add a note first.');
      if (job.answers.ai !== 'api') throw Error(job.answers.ai === 'assistant' ? 'Your assistant answers the notes: ask it to read the review notes for this film.' : 'Change the shots in the plan, then render again.');
      const r = await guard(jobId, 'revising', async signal => { send(jobId, { stage: 'revising' }); return planWithApi(job, style, signal, open); });
      job.plan = r.plan; job.plan_approved = true;
      for (const n of open) { const rep = r.replies.find(x => x.note_id === n.id); n.replies.push({ from: r.service, text: String(rep?.reply || 'Changed as asked.').slice(0, 1000), at: new Date().toISOString() }); n.status = 'answered'; }
      await stepLog(job, 'Notes answered by ' + r.service + '.'); await jobs.write(job);
      await api.render(jobId); return api.publish(jobId, 'Changes from ' + open.length + ' note' + (open.length > 1 ? 's' : '') + ', by ' + r.service);
    },
    async approve(jobId, version) { const job = await jobs.read(jobId), v = job.versions.find(x => x.n === version) || job.versions.at(-1); if (!v) throw Error('There is no version to approve.'); job.approvedVersion = v.n; job.state = 'approved'; await stepLog(job, 'Version ' + v.n + ' approved.'); await jobs.write(job); send(jobId, { stage: 'approved' }); return job; },
    // The approved film becomes a normal project: one clip per shot, in order.
    lessons, saveLessons,
    // 0.17 (5.3): a comment per storyboard frame; "Regenerate" sends them all to the AI as one pass
    async setComments(jobId, comments) {
      const job = await jobs.read(jobId); if (!comments || typeof comments !== 'object') throw Error('Comments must be an object.');
      const ids = new Set((job.plan?.shots || []).map(s => s.id)); job.comments = {};
      for (const [k, v] of Object.entries(comments)) { const t = String(v || '').trim().slice(0, 600); if ((ids.has(k) || k === 'film') && t) job.comments[k] = t; }
      await jobs.write(job); return job;
    },
    async regenerate(jobId) {
      const job = await jobs.read(jobId), style = await styleOf(job); let list = Object.entries(job.comments || {});
      if (!list.length) throw Error('Write a comment on a frame first.');
      // 0.19: plain one-line asks (remove this frame, blue paper, new word, new line, no picture) are done here, no AI
      const quick = quickEdits(job, style, list), original = job.plan;
      const board = async (next, how) => { job.plan = original; keepBoard(job, next); job.plan = next; job.state = 'plan ready'; job.plan_approved = false; await stepLog(job, `Storyboard v${(job.storyboards || []).length + 1} ${how}.`); await jobs.write(job); send(jobId, { stage: 'plan ready' }); return job; };
      if (quick.done.length) {
        list = list.filter(([k]) => !quick.done.includes(k)); job.comments = Object.fromEntries(list); job.lastReplies = quick.replies.map(text => ({ text }));
        if (!list.length || job.answers.ai === 'local') return board(quick.plan, `from ${quick.done.length} comment(s), done without AI`);
        job.plan = quick.plan;
      }
      if (job.answers.ai === 'local') throw Error('Regenerating needs an AI. Connect one in Settings > AI and tools, or change the frames by hand.');
      if (job.answers.ai === 'assistant') { job.state = 'planning'; await jobs.write(job); send(jobId, { stage: 'planning' }); return job; }
      return guard(jobId, 'planning', async signal => {
        send(jobId, { stage: 'planning' });
        const notes = list.map(([shot, text], i) => ({ id: 'c' + i, time: job.timing?.[shot]?.start || 0, shot: shot === 'film' ? null : shot, target: shot === 'film' ? 'film' : 'shot', text }));
        const r = await planWithApi(job, style, signal, notes);
        job.plan = original; keepBoard(job, r.plan); job.plan = r.plan; job.comments = {}; job.state = 'plan ready'; job.plan_approved = false;
        job.lastReplies = quick.replies.map(text => ({ reply: text })).concat(r.replies).slice(0, 40).map(x => ({ text: String(x?.reply || x?.text || '').slice(0, 300) })).filter(x => x.text);
        await stepLog(job, `Storyboard v${(job.storyboards || []).length + 1} written by ${r.service} from ${list.length} comment(s).`); await jobs.write(job); send(jobId, { stage: 'plan ready' }); return job;
      });
    },
    /* 0.19: the storyboard shows every frame drawn. Before there is a voice the times are estimated from the words
       (about 2.9 a second), which is also the length shown to the person before anything is built. */
    estimate(job) {
      const out = {}; let t = 0; const rate = job.answers.narration === 'mac' ? (job.voiceRate || sayRate(job)) / 60 : 2.9;
      for (const s of shotsOf(job)) {
        const ws = s.line.split(/\s+/).filter(Boolean), d = job.answers.narration === 'none' ? (s.seconds || Math.max(2, job.answers.length / Math.max(1, shotsOf(job).length))) : Math.max(1.6, ws.length / rate + 0.35);
        const words = job.answers.narration === 'none' ? [] : ws.map((w, k) => ({ text: w, start: +(t + 0.1 + k * (d - 0.35) / ws.length).toFixed(3), end: +(t + 0.1 + (k + 1) * (d - 0.35) / ws.length).toFixed(3) }));
        const key = String(s.word || '').toLowerCase().split(/\s+/)[0], hit = words.find(w => w.text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '') === key);
        out[s.id] = { start: +t.toFixed(3), end: +(t + d).toFixed(3), words, wordAt: +(hit ? hit.start : t + d * 0.4).toFixed(3) }; t += d;
      }
      return { timing: out, seconds: +t.toFixed(1) };
    },
    async preview(jobId) {
      const job = await dressOld(await jobs.read(jobId)); if (!job.plan) return { frames: {}, seconds: 0 };
      const p = await pack(job.style); if (p.style.scene) await musicOf(job); if (job.answers.brand && brandKit) job.brandKit = brandKit.forScene(); else if (job.answers.brand_look && brandLook) job.brandKit = brandLook(job.answers.brand_look); const est = api.estimate(job); est.timing = onDownbeats(job, est.timing);
      /* 0.20: an animated reel has no frames to show until its scene is drawn */
      if (p.style.scene) { try { await ensureScene(job, p, est.timing); } catch (e) { send(jobId, { stage: 'scene failed', error: e.message }); throw e; } send(jobId, { stage: 'scene ready' }); }
      // for the stills every frame is held a second longer, so the next sheet has not started sliding over it
      const held = {}; shotsOf(job).forEach((s, i) => { const t = est.timing[s.id], d = i * 1.2; held[s.id] = { start: t.start + d, end: t.end + d + 1.2, wordAt: t.wordAt + d, words: t.words.map(w => ({ ...w, start: w.start + d, end: w.end + d })), stillAt: t.end + d + 0.45 }; });
      previewing = previewing.catch(() => { }).then(() => renderer.stills({ job, timing: held, pack: p, folder: jobs.folder(jobId) }));
      const files = await previewing;
      return { frames: Object.fromEntries(Object.entries(files).map(([id, f]) => [id, 'board/' + path.basename(f)])), seconds: est.seconds, asked: job.answers.length };
    },
    /* 0.19: the film arrives in the editor as parts the person can change: one silent clip per frame on the video
       track, and the narration, the music and every paper sound as their own pieces on the audio tracks. */
    /* 0.19: the film goes to the editor as a project made of parts: one clip per frame on V1, one narration piece per
       frame, the paper sounds of each frame and the music. Which part belongs to which frame is kept (job.editor), so a
       rebuild changes only the parts of the frames that changed, in the same project, keeping the person's own edits.
       { fresh: true } makes a new project instead. */
    async openInEditor(jobId, { fresh = false, all = false } = {}) {
      const job = await jobs.read(jobId), v = job.versions.find(x => x.n === job.approvedVersion) || job.versions.at(-1); if (!v) throw Error('There is no version yet.');
      const shots = v.shots.map(s => ({ ...s, ...(v.plan?.shots || job.plan.shots).find(x => x.id === s.id) }));
      const folder = path.join(jobs.folder(jobId), 'editor-v' + v.n), last = job.lastRender || {};
      const silent = shots.map(s => path.join(jobs.folder(jobId), 'shots', s.id + '-' + (v.keys || {})[s.id] + '.mp4'));
      const layered = silent.every(f => fs.existsSync(f));
      const NAMES = { 'paper-slide': 'Paper slide', 'paper-flick': 'Paper flick', 'paper-tap': 'Paper tap', marker: 'Marker', whoosh: 'Whoosh', pop: 'Pop' };
      const named = async (file, name) => { await fsp.mkdir(folder, { recursive: true }); const f = path.join(folder, name + path.extname(file)); await fsp.copyFile(file, f); return f; };
      const clipFile = (s, i) => named(silent[i], String(i + 1).padStart(2, '0') + ' ' + String(s.word || 'Frame').replace(/[^\p{L}\p{N} -]/gu, '').slice(0, 20));
      const segOf = id => (v.segments || last.segments || []).find(x => x.id === id);
      const cuesIn = s => { const t = v.timing[s.id]; return (v.cues || last.cues || []).filter(c => c[0] >= t.start && c[0] < t.end - 0.05 && c[0] < v.timing[shots.at(-1).id].end - 0.7); };
      const soundIds = {}; const soundAsset = async (pid, name) => { if (soundIds[name]) return soundIds[name]; const a = await register(await named(path.join(await renderer.sounds(), name + '.wav'), NAMES[name] || name)); await editor('import_media', { project_id: pid, assets: [a], add_to_timeline: false }); return (soundIds[name] = a.id); };
      const audioAsset = async (pid, file, name) => { const a = await register(await named(file, name)); await editor('import_media', { project_id: pid, assets: [a], add_to_timeline: false }); return a.id; };
      const vol = g => Math.round(Math.max(20, Math.min(100, g * (last.voice ? 70 : 100))));
      // the sounds of some frames, placed at each frame's clip on the timeline; returns { shotId: { voice, sfx: [] } }
      async function frameSounds(pid, list, clipStart) {
        const edits = [], owner = [];
        for (const s of list) {
          const at = clipStart[s.id]; if (at == null) continue; const t = v.timing[s.id], g = segOf(s.id);
          if (g?.wav && fs.existsSync(g.wav)) { edits.push({ action: 'add_audio_clip', asset_id: await audioAsset(pid, g.wav, 'Narration ' + String(shots.indexOf(s) + 1).padStart(2, '0')), start: at, role: 'voice', volume: 100 }); owner.push([s.id, 'voice']); }
          for (const [ct, name, gain] of cuesIn(s)) { edits.push({ action: 'add_audio_clip', asset_id: await soundAsset(pid, name), start: +(at + ct - t.start).toFixed(3), role: 'sfx', volume: vol(gain) }); owner.push([s.id, 'sfx']); }
        }
        const out = {}; if (!edits.length) return out;
        const r = await editor('apply_edits', { project_id: pid, label: 'Narration and paper sounds', edits });
        (r.results || []).forEach((x, k) => { const [id, kind] = owner[k] || []; if (!id || !x.audio_id) return; out[id] = out[id] || { voice: null, sfx: [] }; if (kind === 'voice') out[id].voice = x.audio_id; else out[id].sfx.push(x.audio_id); });
        return out;
      }
      const brief = async pid => { try { return await editor('get_project', { project_id: pid, detail: 'brief' }); } catch { return null; } };
      const normal = async pid => { try { return await editor('get_project', { project_id: pid }); } catch { return null; } };

      // ---- update the project made before, in place ----
      const ed = job.editor, before = ed && job.versions.find(x => x.n === ed.version);
      if (!fresh && layered && ed?.projectId && before && v.segments !== undefined) {
        const proj = await normal(ed.projectId), clips = proj?.clips || [];
        const ok = proj && Object.values(ed.shots || {}).every(x => clips.some(c => c.id === x.clip && c.asset_id === x.asset));
        if (ok) {
          if (ed.version === v.n && !all) return { project_id: ed.projectId, updated: true, replaced: 0, unchanged: true };
          const pid = ed.projectId, oldOrder = before.shots.map(s => s.id).filter(id => ed.shots[id]), keptOrder = shots.map(s => s.id).filter(id => ed.shots[id] && before.keys?.[id] === v.keys?.[id]);
          // a kept frame whose kept neighbour before it changed is moved: it is put back like a changed one
          const prevKept = {}; oldOrder.filter(id => keptOrder.includes(id)).forEach((id, k, arr) => { prevKept[id] = arr[k - 1] || null; });
          const keep = new Set(all ? [] : keptOrder.filter((id, k) => prevKept[id] === (keptOrder[k - 1] || null)));
          const fresh2 = shots.filter(s => !keep.has(s.id)), gone = Object.keys(ed.shots).filter(id => !keep.has(id));
          const edits = [];
          for (const id of gone) { const a = ed.shots[id].audio || {}; for (const aid of [a.voice, ...(a.sfx || [])].filter(Boolean)) edits.push({ action: 'set_audio_clip', audio_id: aid, remove: true }); }
          // new clips go in after the clip of the frame before them, then the old clips come out
          const list = clips.map(c => c.id), newAssets = {};
          for (const [i, s] of shots.entries()) {
            if (keep.has(s.id)) continue;
            const a = await register(await clipFile(s, i)); await editor('import_media', { project_id: pid, assets: [a], add_to_timeline: false }); newAssets[s.id] = a.id;
            const prev = i ? shots[i - 1].id : null, anchor = prev ? (keep.has(prev) ? ed.shots[prev].clip : 'new:' + prev) : null;
            const pos = anchor ? list.indexOf(anchor) + 1 : (ed.shots[s.id] ? list.indexOf(ed.shots[s.id].clip) : Math.max(0, list.indexOf(ed.shots[shots.find(x => keep.has(x.id))?.id]?.clip)));
            list.splice(Math.max(0, pos), 0, 'new:' + s.id); edits.push({ action: 'insert_clip', asset_id: a.id, position: Math.max(0, pos) });
          }
          const old = gone.map(id => ed.shots[id].clip).filter(id => clips.some(c => c.id === id)); if (old.length) edits.push({ action: 'delete_clips', clip_ids: old });
          // drop sound removals for sounds the person already deleted
          const have = new Set(((await brief(pid))?.audio || []).map(x => x[0]));
          const batch = edits.filter(e => e.action !== 'set_audio_clip' || have.has(e.audio_id));
          const r = await editor('apply_edits', { project_id: pid, label: 'Storyboard changes', edits: batch });
          const inserted = (r.results || []).filter(x => x.action === 'insert_clip');
          const map = {}; for (const id of keptOrder) if (keep.has(id)) map[id] = ed.shots[id];
          fresh2.forEach((s, k) => { map[s.id] = { clip: inserted[k]?.clip_id, asset: newAssets[s.id], audio: { voice: null, sfx: [] } }; });
          const after = await brief(pid), starts = Object.fromEntries((after?.clips || []).map(c => [c[0], c[1]]));
          const placed = await frameSounds(pid, fresh2, Object.fromEntries(fresh2.map(s => [s.id, starts[map[s.id].clip]])));
          for (const [id, a] of Object.entries(placed)) map[id].audio = a;
          // music: laid again when the film's length changed
          let music = ed.music || null; const oldEnd = before.timing[before.shots.at(-1).id].end, newEnd = v.timing[shots.at(-1).id].end;
          if (music && Math.abs(oldEnd - newEnd) > 0.05 && job.answers.music_file && fs.existsSync(job.answers.music_file)) {
            try { if (have.has(music)) await editor('set_audio_clip', { project_id: pid, audio_id: music, remove: true }); const m = await editor('add_audio_clip', { project_id: pid, asset_id: await audioAsset(pid, job.answers.music_file, 'Music'), start: 0, role: 'music', volume: last.voice ? 18 : 60, fade_in: 0.4, fade_out: 1.2 }); music = m.audio_id; } catch (e) { log('style to editor, music: ' + e.message); }
          }
          job.editor = { projectId: pid, version: v.n, shots: map, music }; job.projectId = pid; await jobs.write(job);
          return { project_id: pid, updated: true, replaced: fresh2.length, removed: gone.filter(id => !shots.some(s => s.id === id)).length, clips: shots.length, voice: !!last.voice, music: !!music, sounds: 0 };
        }
      }

      // ---- a new project ----
      const files = layered ? await Promise.all(shots.map((s, i) => clipFile(s, i))) : await renderer.splitShots({ file: v.file, job: { ...job, plan: { ...job.plan, shots } }, timing: v.timing, folder });
      const assets = []; for (const f of files) assets.push(await register(f));
      const r = await editor('create_draft', { name: (job.plan?.title || job.name).slice(0, 60), assets, style: style0(job), canvas: job.answers.shape });
      const added = { voice: false, music: false, sounds: 0 }, pid = r.project_id, map = {}; let music = null;
      if (layered) {
        const clips = (await normal(pid))?.clips || [];
        shots.forEach((s, i) => { const c = clips[i]; if (c) map[s.id] = { clip: c.id, asset: c.asset_id, audio: { voice: null, sfx: [] } }; });
        const perFrame = !!(v.segments || []).length;
        if (perFrame) {
          try { const placed = await frameSounds(pid, shots, Object.fromEntries(clips.slice(0, shots.length).map((c, i) => [shots[i].id, c.start]))); for (const [id, a] of Object.entries(placed)) { if (map[id]) map[id].audio = a; added.voice = added.voice || !!a.voice; added.sounds += a.sfx.length; } }
          catch (e) { log('style to editor, sounds: ' + e.message); added.soundsError = String(e.message).slice(0, 200); }
        } else {
          // a recording of the person: one narration piece; the paper sounds as their own pieces
          try { if (last.voice && fs.existsSync(last.voice)) { await editor('add_audio_clip', { project_id: pid, asset_id: await audioAsset(pid, last.voice, 'Narration'), start: 0, role: 'voice', volume: 100 }); added.voice = true; } } catch (e) { log('style to editor, voice: ' + e.message); }
          try { const placed = await frameSounds(pid, shots, Object.fromEntries(clips.slice(0, shots.length).map((c, i) => [shots[i].id, c.start]))); for (const [id, a] of Object.entries(placed)) { if (map[id]) map[id].audio = a; added.sounds += a.sfx.length; } } catch (e) { log('style to editor, sounds: ' + e.message); }
        }
        try { const m = job.answers.music_file; if (m && fs.existsSync(m)) { music = (await editor('add_audio_clip', { project_id: pid, asset_id: await audioAsset(pid, m, 'Music'), start: 0, role: 'music', volume: last.voice ? 18 : 60, fade_in: 0.4, fade_out: 1.2 })).audio_id; added.music = true; } } catch (e) { log('style to editor, music: ' + e.message); }
      }
      job.projectId = pid; job.editor = layered && v.segments !== undefined ? { projectId: pid, version: v.n, shots: map, music } : null; await jobs.write(job);
      return { project_id: pid, clips: files.length, created: true, ...added };
    },
    /* 0.19: what changed in the storyboard since the film in the editor was built, without drawing anything */
    async changes(jobId) {
      const job = await jobs.read(jobId), v = job.versions.find(x => x.n === job.approvedVersion) || job.versions.at(-1), now = shotsOf(job);
      const project = job.projectId ? !!(await editor('get_project', { project_id: job.projectId, detail: 'brief' }).catch(() => null)) : false;
      if (!v) return { built: false, project, total: now.length };
      if (!v.plan || v.settings !== settingsKey(job, (await pack(job.style)).version)) return { built: true, known: false, same: false, project, total: now.length, redraw: now.length, version: v.n };
      const before = new Map(v.plan.shots.map((s, i) => [s.id, { s, i }])), redraw = new Set(); let changed = 0;
      now.forEach((s, i) => {
        const b = before.get(s.id), next = now[i + 1], bNext = b && v.plan.shots[b.i + 1];
        if (!b || canon(b.s) !== canon(s)) { changed++; redraw.add(s.id); }
        if (b && (b.i === 0) !== (i === 0)) redraw.add(s.id);
        if ((next?.id || null) !== (bNext?.id || null) || (next && bNext && (next.paper || null) !== (bNext.paper || null) && canon(next) !== canon(bNext))) redraw.add(s.id);
      });
      const removed = v.plan.shots.filter(s => !now.some(x => x.id === s.id)).length; changed += removed;
      const moved = now.map(s => s.id).filter(id => before.has(id)).join() !== v.plan.shots.map(s => s.id).filter(id => now.some(x => x.id === id)).join();
      return { built: true, known: true, same: !changed && !moved, changed, removed, moved, redraw: redraw.size, total: now.length, project, version: v.n };
    },
    /* 0.19: build the film: only frames whose file is missing are drawn ({ all } draws every frame again and records the
       voice again); a new version is made only when something changed */
    async build(jobId, { all = false } = {}) {
      let job = await jobs.read(jobId); if (!job.plan) throw Error('There is no plan yet.');
      if (all) delete job.voiceRate;
      if (!job.plan_approved || all) { job.plan_approved = true; job.state = 'plan approved'; await jobs.write(job); }
      const last = job.versions.find(x => x.n === job.approvedVersion) || job.versions.at(-1);
      const r = await api.render(jobId, { force: all }); job = await jobs.read(jobId);
      const same = !all && last?.mixKey && last.mixKey === job.lastRender.mixKey;
      let version = last?.n, changed = [];
      if (!same) { const p = await api.publish(jobId, all ? 'Every frame drawn again' : r.rendered.length ? r.rendered.length + ' frame' + (r.rendered.length > 1 ? 's' : '') + ' drawn again' : 'Made in Video Catter'); version = p.version; changed = p.changed_shots; }
      await api.approve(jobId, version);
      return { version, rendered: r.rendered, changed, unchanged: !!same };
    },
    cancel(jobId) { if (busy && (!jobId || busy.jobId === jobId)) { busy.controller.abort(); return true; } return false; },
    busy: () => busy && { jobId: busy.jobId, stage: busy.stage },
    /* 0.19.1: tidy the film list: rename, and a copy that shares nothing with the first film (its files are copied,
       every path inside is rewritten to the new folder, and the link to the editor project is not carried over) */
    /* 0.20: draws an animated reel's scene again, with what the person wants different */
    async redrawScene(jobId, note = '') { const job = await jobs.read(jobId), p = await pack(job.style); if (!p.style.scene) throw Error('This style has no scene to draw again.'); if (!job.plan) throw Error('There is no plan yet.'); if (busy?.jobId === jobId) throw Error('Wait for the film to finish.'); try { await ensureScene(job, p, api.estimate(job).timing, { force: true, note: String(note || '').slice(0, 500) }); } catch (e) { send(jobId, { stage: 'scene failed', error: e.message }); throw e; } send(jobId, { stage: 'scene ready' }); return jobs.read(jobId); },
    /* 0.20: draw the scene again to fix what the checks found in the text (the person starts it; their AI does it) */
    async fixFromChecks(jobId) {
      const job = await jobs.read(jobId), bad = (job.checks?.checks || []).filter(c => c.fixable === 'scene' && c.status === 'fail');
      if (!bad.length) throw Error('The checks found nothing to fix in the scene.');
      return api.redrawScene(jobId, 'Fix what the checks measured in the last render, and keep everything else as it is. ' + bad.map(c => c.name + ': ' + c.detail + ' ' + (c.fix || '')).join(' ').slice(0, 480));
    },
    async rename(jobId, name) { const job = await jobs.read(jobId); const n = String(name || '').replace(/\s+/g, ' ').trim().slice(0, 80); if (!n) throw Error('Give the film a name.'); job.name = n; await jobs.write(job); send(jobId, { stage: 'note' }); return true; },
    async duplicate(jobId) {
      if (busy?.jobId === jobId || writingW.has(jobId)) throw Error('Wait until this film is finished, then copy it.');
      const job = await jobs.read(jobId), id = 'job-' + crypto.randomBytes(5).toString('hex'), from = jobs.folder(jobId), to = jobs.folder(id);
      await fsp.cp(from, to, { recursive: true, errorOnExist: true, force: false, mode: fs.constants.COPYFILE_FICLONE });
      try { const copy = JSON.parse(JSON.stringify(job).split(jobId).join(id)); copy.id = id; copy.name = (String(job.name || 'Film').slice(0, 74) + ' copy'); copy.projectId = null; copy.editor = null; copy.created = new Date().toISOString(); await fsp.rm(path.join(to, 'job.json'), { force: true }); await jobs.write(copy); }
      catch (e) { await fsp.rm(to, { recursive: true, force: true }); throw e; }
      send(id, { stage: 'created' }); return id;
    },
    async remove(jobId) { if (busy?.jobId === jobId) throw Error('Stop it first.'); const f = jobs.folder(jobId); await fsp.rm(f, { recursive: true, force: true }); return true; },
    async get(jobId) { return dressOld(await jobs.read(jobId)); },
    writerState: jobId => ({ writer: writingW.get(jobId) || null, writer_step: stepW.get(jobId) || null, writer_error: writeErr.get(jobId) || null }),
    writers: async () => (writer && await writer.available().catch(() => [])) || [],
    write: async (jobId, who) => { const j = await jobs.read(jobId); if (j.plan) throw Error('The plan is already written.'); autoWrite(jobId, typeof who === 'string' ? who : null, true).catch(() => { }); await new Promise(r => setTimeout(r, 60)); return { ...await api.get(jobId), ...api.writerState(jobId) }; },
    stopWriting: jobId => !!writer?.stop(jobId),
    voices
  };

  // ---- connector tools (section 13.4) ----
  const view = job => ({
    job_id: job.id, name: job.name, style: job.style, state: job.state, plan_approved: job.plan_approved, answers: job.answers,
    plan: job.plan, images: Object.fromEntries(Object.entries(job.images).map(([k, v]) => [k, { name: v.name, kind: v.kind, credit: v.credit }])),
    versions: job.versions.map(v => ({ version: v.n, created: v.created, summary: v.summary, changed_shots: v.changed, seconds: v.duration })),
    shot_times: job.timing ? Object.fromEntries(Object.entries(job.timing).map(([k, t]) => [k, { start: t.start, end: t.end, word_at: t.wordAt }])) : null,
    open_notes: job.notes.filter(n => n.status === 'open').length, approved_version: job.approvedVersion,
    storyboard_comments: job.comments && Object.keys(job.comments).length ? job.comments : undefined,
    next: !job.plan ? 'Write the plan, add pictures with add_generated_image, then call save_plan.' : !job.plan_approved ? 'Wait for the person to approve the plan in Video Catter (call get_style_job again).' : !job.versions.length ? 'Call render_film, then publish_version.' : job.state === 'approved' ? 'The person approved version ' + job.approvedVersion + '. Nothing more to do.' : 'Read get_review_notes; change shots with set_shot; answer with reply_to_note; then render_film and publish_version.'
  });
  async function execute(name, args, context = {}) {
    switch (name) {
      case 'list_styles': { const c = await api.catalog(); return { data: { installed: c.styles.map(s => ({ style_id: s.id, name: s.name, version: s.version, summary: s.summary, looks: s.looks, shapes: s.shapes, lengths: s.lengths })), not_downloaded: (c.available || []).filter(a => !a.installed).map(a => ({ style_id: a.id, name: a.name, note: 'The person downloads it in Video Catter → Styles.' })), jobs: (await jobs.list()).slice(0, 20) } }; }
      case 'get_style': return { data: await api.style(args.style_id) };
      case 'get_style_job': return { data: view(await jobs.read(args.job_id)) };
      case 'start_style_job': { const job = await api.start({ style: args.style_id, name: args.name, answers: { topic: args.topic, script: args.script, length: args.length, shape: args.shape, look: args.look, narration: args.narration || 'mac', voice: args.voice, captions: args.captions, brand: args.brand === true, brand_look: args.brand_look, ai: 'assistant' } }); return { data: view(job) }; }
      case 'save_plan': { const job = await api.savePlan(args.job_id, args.plan); return { data: { ...view(job), next: 'The person now reviews the plan in Video Catter. Call get_style_job to see when it is approved.' } }; }
      case 'add_generated_image': {
        let file = null; if (args.file) file = await inboxFile(args.job_id, args.file) || await allowed(args.file, context.folders || [], 'picture');
        return { data: await api.addImage(args.job_id, { file, data: args.data_base64, mime: args.mime_type, name: args.name, credit: args.credit, cutout: args.cutout }) };
      }
      case 'set_shot': return { data: await api.setShot(args.job_id, args.shot_id, args.changes || {}) };
      case 'render_shot': { const r = await api.render(args.job_id, { only: [args.shot_id] }); return { data: { rendered: r.rendered, note: 'The shot is ready. render_film joins the whole film.' } }; }
      case 'render_film': { const r = await api.render(args.job_id); return { data: { ...r, file: undefined, next: 'Call publish_version with a one-line summary of what changed.' } }; }
      case 'get_review_notes': { const job = await jobs.read(args.job_id); const notes = job.notes.filter(n => args.include_closed || n.status === 'open'); return { data: { notes: notes.map(n => ({ note_id: n.id, version: n.version, time: n.time, shot_id: n.shot, about: n.target === 'film' ? 'whole film' : 'this shot', text: n.text, drawing_svg: n.drawing, status: n.status, replies: n.replies })), versions: job.versions.length } }; }
      case 'reply_to_note': return { data: await api.replyNote(args.job_id, args.note_id, args.reply, args.resolved) };
      case 'publish_version': return { data: await api.publish(args.job_id, args.summary) };
    }
    throw Error('Unknown style tool.');
  }
  // ---- 0.19.1: each film has a private drop folder in this app's own data, where an assistant may leave its pictures.
  // A file is taken from there only after its real path (links resolved) is checked to be inside that one folder.
  const inboxOf = jobId => path.join(dir, 'inbox', String(jobId).replace(/[^\w-]/g, '').slice(0, 60));
  async function inboxFile(jobId, file) {
    if (typeof file !== 'string' || !/^[\w-]{4,60}$/.test(String(jobId || ''))) return null;
    const box = inboxOf(jobId); let realBox, real;
    try { realBox = await fsp.realpath(box); real = await fsp.realpath(path.resolve(box, file)); } catch { return null; }
    if (!real.startsWith(realBox + path.sep) || !/\.(png|jpe?g|webp|heic|tiff?)$/i.test(real)) return null;
    const st = await fsp.stat(real); return st.isFile() && st.size < 40e6 ? real : null;
  }
  // ---- 0.19.1: a background assistant (src/ai/assistants.cjs) writes the plan by itself; its steps arrive through the connector
  const writingW = new Map(), writeErr = new Map(), stepW = new Map();
  const STEP = { get_style_job: 'Reading your answers', get_style: 'Reading the style', add_generated_image: 'Adding a picture', generate_media: 'Making a picture', save_plan: 'Saving the plan' };
  function step(name, a) { const id = a?.job_id && writingW.has(a.job_id) ? a.job_id : writingW.size === 1 ? [...writingW.keys()][0] : null; if (!id) return; const w = stepW.get(id) || { calls: 0 }; stepW.set(id, { ...w, label: STEP[name] || w.label || 'Working', calls: w.calls + 1, since: w.since || Date.now() }); send(id, { stage: 'writer' }); }
  async function autoWrite(jobId, pick = null, manual = false) {
    if (!writer || writingW.has(jobId)) return false;
    const job = await jobs.read(jobId).catch(() => null); if (!job || job.plan || job.answers.ai !== 'assistant') { if (manual) throw Error('This film does not need a plan from an assistant now.'); return false; }
    const list = await writer.available().catch(() => []), who = (list.find(x => x.name === pick) || list[0])?.name;
    if (!who) { if (manual) throw Error('Set up an assistant in Settings > AI and tools first.'); return false; }
    writingW.set(jobId, who); writeErr.delete(jobId); stepW.set(jobId, { label: 'Starting ' + who, calls: 0, since: Date.now() }); send(jobId, { stage: 'writer' });
    const box = inboxOf(jobId); await fsp.mkdir(box, { recursive: true, mode: 0o700 });
    /* 0.20 (prompting review): the steps in order, the stop point, and pictures only for styles that use them (a scene
       style draws everything itself, and the style's own instructions say so: one rule, no contradiction) */
    const scenic = !!(await pack(job.style).catch(() => null))?.style?.scene, title = String(job.name || '').replace(/[^\p{L}\p{N} ._()-]/gu, '').slice(0, 80);
    const prompt = ['You are making the storyboard of a Video Catter style film for one person: ' + jobId + (title ? ' ("' + title + '")' : '') + '.', '', '<steps>',
      '1. Call get_style_job with job_id ' + jobId + ' to read the person\'s answers (topic or script, length, language).',
      '2. Call get_style with style_id ' + job.style + ' and follow it exactly: it says how a plan for this style is written.',
      scenic ? '3. This style draws every picture in code, so add no pictures.' : '3. Pictures: make each one the plan uses with the Video Catter tool generate_media (the person\'s own picture service), or save picture files you made into ' + box + ' and pass that path to add_generated_image. Add each one to this film.',
      '4. Call save_plan once with the whole plan.', '</steps>', '',
      'Stop after save_plan: the person checks the storyboard in Video Catter before anything is rendered. Work only through the Video Catter tools: other projects, the shell, downloads and other files on this computer stay untouched, because the person has not asked for anything there.'].join('\n');
    try { await writer.write(jobId, job.name, who, prompt, async () => !!(await jobs.read(jobId).catch(() => null))?.plan); } catch (e) { writeErr.set(jobId, e?.stopped ? 'Stopped.' : String(e?.message || e).slice(0, 300)); }
    writingW.delete(jobId); stepW.delete(jobId);
    const after = await jobs.read(jobId).catch(() => null); if (after && !after.plan && !writeErr.has(jobId)) writeErr.set(jobId, who + ' stopped without saving a plan. Try again.');
    if (after?.plan) await stepLog(after, 'Plan written by ' + who + '.').then(() => jobs.write(after)).catch(() => { });
    send(jobId, { stage: after?.plan ? 'plan ready' : 'writer' });
    return true;
  }
  return { ...api, execute: (name, a, context) => { step(name, a); return execute(name, a, context); }, view };
}
module.exports = { createStylesHost };
