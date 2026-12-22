'use strict';
// Sim Things style in the main process: talking-head footage in, a paper-collage film out, in the steps of the original
// reels. footage -> content cut -> storyboard (the person's AI, their assistant, or the style's own rules) -> approval ->
// film and sound -> the editor. The rules are in src/simthings/rules, the storyboard checks in plan.js, the picture in
// render.cjs (the reel artifact's own engine), the sound in sound.cjs. Everything is kept in one folder per film:
//   <app data>/styles/jobs/talk-xxxxxxxxxx/talk.json   images/  board/  blocks/  sound/  versions/
const fs = require('node:fs'), fsp = require('node:fs/promises'), path = require('node:path'), crypto = require('node:crypto'), { execFile } = require('node:child_process');
const P = require('./plan.js'), GX = require('./graphics.js'), CUT = require('./cut.cjs'), SND = require('./sound.cjs'), { createSimRenderer, videoStart, url, hash } = require('./render.cjs'), LAYERS = require('../engines/simlayers-v26.js');
const { ff } = require('../styles/render.cjs'), { preparePicture } = require('../styles/cutout.cjs');
const STYLE = 'sim-things', NAME = 'Sim Things', RULES = path.join(__dirname, 'rules');
const text = (s, n) => String(s == null ? '' : s).replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ').trim().slice(0, n), r2 = n => Math.round(n * 100) / 100, clone = x => JSON.parse(JSON.stringify(x));
const unpacked = f => f.replace(/app\.asar([\\/])/, 'app.asar.unpacked$1');

const EL = { type: 'object', description: 'See section 5 of the instructions.', properties: { id: { type: 'string' }, kind: { type: 'string', enum: ['text', 'count', 'image', 'graphic', 'svg'] }, at: { type: 'number' }, until: { type: 'number' }, x: { type: 'number' }, y: { type: 'number' }, w: { type: 'number' }, z: { type: 'number' }, r: { type: 'number' }, an: { type: 'string' }, type: { type: 'string' }, text: { type: 'string' }, size: { type: 'number' }, from: { type: 'number' }, to: { type: 'number' }, prefix: { type: 'string' }, suffix: { type: 'string' }, seconds: { type: 'number' }, image: { type: 'string' }, edge: { type: 'number' }, shadow: { type: 'number' }, blur: { type: 'number' }, flip: { type: 'boolean' }, circle: { type: 'boolean' }, op: { type: 'number' }, graphic: { type: 'string' }, with: { type: 'object' }, svg: { type: 'string' }, fromx: { type: 'number' }, fromy: { type: 'number' }, fromr: { type: 'number' }, move: { type: 'array', items: { type: 'object' } }, shake: { type: 'object' } }, required: ['kind', 'at'] };
const PLAN = { type: 'object', properties: { title: { type: 'string' }, changed_only: { type: 'boolean', description: 'true: only the blocks and images sent here change; everything else stays as it is.' }, images: { type: 'array', items: { type: 'object', properties: { id: { type: 'string' }, kind: { type: 'string', enum: ['cast', 'prop', 'set', 'archive'] }, name: { type: 'string' }, prompt: { type: 'string' }, like: { type: 'string' } }, required: ['id', 'kind', 'name', 'prompt'] } }, blocks: { type: 'array', items: { type: 'object', properties: { id: { type: 'string' }, remove: { type: 'boolean' }, t0: { type: 'number' }, route: { type: 'string', enum: P.ROUTES }, name: { type: 'string' }, line: { type: 'string' }, see: { type: 'string' }, text: { type: 'string' }, sound: { type: 'string' }, bg: { type: 'string', enum: Object.keys(P.BGS) }, picture: { type: 'string' }, blur: { type: 'number' }, camera: { type: 'object' }, fx: { type: 'string' }, els: { type: 'array', items: EL }, sfx: { type: 'array', items: { type: 'object', properties: { at: { type: 'number' }, find: { type: 'string' }, db: { type: 'number' }, seconds: { type: 'number' }, ends_here: { type: 'boolean' } }, required: ['at', 'find'] } } }, required: ['id'] } }, replies: { type: 'array', items: { type: 'object', properties: { note_id: { type: 'string' }, reply: { type: 'string' } } } } }, required: ['blocks'] };
const TAKES = { type: 'object', properties: { takes: { type: 'array', description: 'In the order of the film.', items: { type: 'object', properties: { file: { type: 'integer' }, from: { type: 'integer', description: 'Number of the first word kept.' }, to: { type: 'integer', description: 'Number of the last word kept.' }, beat: { type: 'string', description: '1 to 4 words.' } }, required: ['file', 'from', 'to'] } }, notes: { type: 'array', items: { type: 'string' }, description: 'Faults that remain and changed numbers or names, one sentence each.' } }, required: ['takes'] };

function createTalkHost({ basicChecks = null, known = () => false, dir, BrowserWindow, ffmpeg, sharp, liftBin = null, headsBin = null, speechWords, aiAdapter, register, editor, allowed, assetFile, soundLib = () => null, soundFile = async () => null, sfxDir, musicDir, lessonText = async () => '', notify = () => { }, log = () => { }, pictureTool = null, writer = null, director = null }) {
  const root = path.join(dir, 'jobs'), renderer = createSimRenderer({ BrowserWindow, ffmpeg, log }), cache = new Map();
  let busy = null, writing = Promise.resolve(); const send = (job, data) => notify({ jobId: job.id || job, talk: true, ...data });
  const isTalk = id => /^talk-[a-f0-9]{10}$/.test(String(id || '')), folder = id => { if (!isTalk(id)) throw Error('That is not a talking-head film.'); return path.join(root, id); };
  async function read(id) { if (cache.has(id)) return cache.get(id); const f = path.join(folder(id), 'talk.json'); let j; try { j = JSON.parse(await fsp.readFile(f, 'utf8')); } catch { throw Error('There is no film ' + id + '.'); } cache.set(id, j); return j; }
  async function write(job) { job.updated = new Date().toISOString(); cache.set(job.id, job); const f = path.join(folder(job.id), 'talk.json'), t = f + '.' + crypto.randomUUID().slice(0, 8) + '.part', s = JSON.stringify(job); writing = writing.then(async () => { await fsp.mkdir(path.dirname(f), { recursive: true }); await fsp.writeFile(t, s); await fsp.rename(t, f); }); try { await writing; } catch (e) { writing = Promise.resolve(); throw e; } return job; }
  const note = (job, t) => { job.log = [...(job.log || []).slice(-80), { at: new Date().toISOString(), text: t }]; };
  async function guard(id, stage, fn) { if (busy) throw Error(busy.id === id ? 'This film is already being worked on.' : 'Another film is being made. Wait for it or stop it.'); const c = new AbortController(); busy = { id, stage, c }; try { return await fn(c.signal, () => c.signal.aborted); } catch (e) { throw c.signal.aborted ? Error('Stopped.') : e; } finally { busy = null; } }
  const rules = async () => { const out = []; for (const f of (await fsp.readdir(RULES)).sort()) if (f.endsWith('.md')) out.push(await fsp.readFile(path.join(RULES, f), 'utf8')); return out; };
  /* 0.20: the Director's brief (src/knowledge) comes first, with this person's taste and the talking-head preset */
  const guide = step => { try { return director ? director.brief({ step, kind: 'talking-head', max: 12000 }) + '\n\n' : ''; } catch { return ''; } };
  const instructions = async () => guide('plan') + (await rules()).join('\n\n') + '\n' + GX.guide();
  const music = async () => { try { const m = JSON.parse(await fsp.readFile(path.join(__dirname, '../music/catalog.json'), 'utf8')), l = Array.isArray(m) ? m : Object.values(m).at(-1); return l.map((x, i) => ({ id: 'music' + i, name: x.name, mood: x.mood, duration: x.duration, file: x.file })); } catch { return []; } };

  // ---------------------------------------------------------------- 1. footage -> cut
  const heads = headsBin && fs.existsSync(headsBin) ? (file, a, b) => new Promise((res, rej) => execFile(headsBin, [file, a.toFixed(3), b.toFixed(3), '5'], { timeout: 600000, maxBuffer: 6e7 }, (e, out) => { if (e) return rej(e); try { res(JSON.parse(out)); } catch (x) { rej(x); } })) : null;
  async function pickTakes(job, files, signal) {
    const a = aiAdapter(), said = files.map((f, i) => 'File ' + i + ' (' + f.name + ', ' + f.duration.toFixed(1) + ' s):\n' + f.words.map((w, k) => k + ':' + w.text + '@' + w.start.toFixed(2) + (w.end - w.start > 1 ? '(lasts ' + (w.end - w.start).toFixed(1) + 's)' : '')).join(' ')).join('\n\n');
    const convo = a.client.start({ system: guide('cut') + (await rules())[0] + await lessonText(STYLE) + '\n\nYou choose the takes inside the Video Catter app. Answer only by calling choose_takes. Word numbers start again at 0 in every file. One entry per stretch that is spoken without a restart inside it.', tools: [{ name: 'choose_takes', description: 'Saves which words are kept, in the order of the film.', inputSchema: TAKES }], prompt: (job.answers.script ? 'The script:\n' + job.answers.script + '\n\n' : 'There is no script: keep every idea once, in the order it was said.\n\n') + 'What was said (number:word@second):\n' + said, signal });
    let results = null; for (let k = 0; k < 3; k++) {
      const r = await convo.next(results), c = r.calls.find(x => x.name === 'choose_takes'); if (!c) break;
      const bad = [], list = (Array.isArray(c.args?.takes) ? c.args.takes : []).map(t => ({ file: +t.file | 0, from: +t.from | 0, to: +t.to | 0, beat: text(t.beat, 40) })); list.forEach((t, i) => { const n = files[t.file]?.words.length; if (!n || t.from < 0 || t.to >= n || t.to < t.from) bad.push('entry ' + i + ' is outside the words of its file'); });
      if (list.length && !bad.length) return { takes: list, notes: (c.args.notes || []).map(x => text(x, 240)).slice(0, 12) }; results = [{ id: c.id, name: c.name, text: 'Not saved: ' + (bad.join('; ') || 'no takes') + '.', isError: true }];
    } return null;
  }
  async function makeCut(job, signal, cancelled) {
    const jf = folder(job.id), files = []; send(job, { stage: 'listening', index: 0, total: job.source.length });
    for (const [i, s] of job.source.entries()) {
      if (!fs.existsSync(s.path)) throw Error('“' + s.name + '” cannot be found. Connect its drive.'); const info = await CUT.about(ffmpeg, s.path); if (!info.width) throw Error('“' + s.name + '” is not a video.'); if (!info.audio) throw Error('“' + s.name + '” has no sound.');
      send(job, { stage: 'listening', index: i, total: job.source.length }); const words = s.words?.length ? s.words : await speechWords(s.path); if (cancelled()) throw Error('Stopped.'); s.words = words; files.push({ ...info, path: s.path, name: s.name, words });
    }
    if (files.reduce((n, f) => n + f.words.length, 0) < 3) throw Error('No speech was heard in this video.');
    const progress = d => send(job, d); let cut;
    if (job.answers.cut === 'keep') {
      const f = files[0], c = await CUT.conform({ ffmpeg, file: f.path, info: f, folder: jf, heads, progress, cancelled }); cut = { file: 'cut.mp4', duration: c.duration, shots: c.segs.map(s => ({ t0: r2(s.t0), t1: r2(s.t1), kind: s.kind, hair: s.hair })), words: f.words.filter(w => w.start < c.duration) };
    } else {
      let chosen = null; if (job.answers.ai === 'api') { send(job, { stage: 'takes' }); try { chosen = await pickTakes(job, files, signal); } catch (e) { if (cancelled()) throw e; log('sim things takes: ' + e.message); } }
      for (const f of files) { f.sound = await CUT.pcm(ffmpeg, f.path); f.rate = 16000; }
      const segs = CUT.editList(files, chosen?.takes || null); if (!segs.length) throw Error('Nothing was left after the cut. Choose “Keep my edit”.'); await CUT.makeCut({ ffmpeg, files, segs, folder: jf, heads, progress, cancelled });
      cut = { file: 'cut.mp4', duration: segs.at(-1).t1, shots: segs.map(s => ({ t0: s.t0, t1: s.t1, kind: s.kind, hair: s.hair, from: [s.file, r2(s.in), r2(s.out)] })), words: CUT.wordsOnCut(files, segs), notes: chosen?.notes || [] };
    }
    cut.words = cut.words.map(w => ({ text: w.text, start: r2(w.start), end: r2(w.end) })); cut.key = hash([cut.shots, cut.duration, job.source.map(s => s.path), Date.now()]); job.cut = cut;
    if (cut.words.length < 3) throw Error('No speech was left on the cut.'); if (cut.duration > 190) note(job, 'The cut is longer than three minutes.'); note(job, 'Cut made: ' + cut.duration.toFixed(1) + ' s, ' + cut.shots.length + ' shots.'); await write(job); return job;
  }

  // ---------------------------------------------------------------- 2. cut -> storyboard
  const ctxOf = job => ({ duration: job.cut.duration, words: job.cut.words, shots: job.cut.shots, images: job.images || {} });
  function merge(job, args) {
    if (!args || typeof args !== 'object') throw Error('The storyboard is empty.'); if (!args.changed_only || !job.plan) return args;
    const list = clone(job.plan.blocks), imgs = clone(job.plan.images); for (const m of args.images || []) { const i = imgs.findIndex(x => x.id === m.id); if (i < 0) imgs.push(m); else imgs[i] = m; }
    for (const b of args.blocks || []) { const i = list.findIndex(x => x.id === b.id); if (b.remove) { if (i >= 0) list.splice(i, 1); } else if (i < 0) list.push(b); else list[i] = { ...b, t0: b.t0 ?? list[i].t0, route: b.route || list[i].route }; } return { title: args.title || job.plan.title, images: imgs, blocks: list };
  }
  function keep(job, next, notes) { job.boards = (job.boards || []).slice(-11); if (job.plan && JSON.stringify(job.plan) !== JSON.stringify(next)) { job.boards.push({ n: (job.boards.at(-1)?.n || 0) + 1, at: new Date().toISOString(), plan: job.plan }); const old = new Map(job.plan.blocks.map(b => [b.id, JSON.stringify(b)])); job.changed = next.blocks.filter(b => old.get(b.id) !== JSON.stringify(b)).map(b => b.id); } else if (!job.plan) job.changed = []; job.plan = next; job.notes_auto = notes; job.state = 'plan ready'; job.plan_approved = false; }
  const imageFile = (job, id) => job.images?.[id] ? path.join(folder(job.id), 'images', job.images[id].file) : null;
  function engine(job, plan = job.plan) { const blocks = P.compile(plan, { url: id => { const f = imageFile(job, id); return f ? url(f) : null; } }), files = Object.keys(job.images || {}).map(id => imageFile(job, id)).filter(Boolean), hashes = Object.fromEntries(plan.blocks.map(b => [b.id, P.pictures(b).map(id => job.images?.[id]?.hash || '')])); return { blocks, files, hashes }; }
  async function draw(job, cancelled = () => false) {
    const at = Object.fromEntries(job.plan.blocks.map(b => [b.id, P.stillAt(b)])), s = await renderer.stills({ ...engine(job), cut: path.join(folder(job.id), job.cut.file), cutKey: job.cut.key, folder: folder(job.id), at, cancelled });
    job.stills = {}; job.zones = []; for (const b of job.plan.blocks) { const x = s[b.id]; if (!x) continue; job.stills[b.id] = { file: path.basename(x.file), at: at[b.id] }; for (const t of P.zones(x.boxes, b)) job.zones.push({ block: b.id, text: t, level: 'look' }); } return job;
  }
  const faults = job => [...(job.notes_auto || []).filter(n => n.level === 'look'), ...(job.zones || [])];
  function brief(job) {
    const c = job.cut, lines = []; let cur = []; for (const w of c.words) { cur.push(w.text + '@' + w.start.toFixed(2)); if (/[.?!।]$/.test(w.text) || cur.length > 13) { lines.push(cur.join(' ')); cur = []; } } if (cur.length) lines.push(cur.join(' '));
    return 'The cut is ' + c.duration.toFixed(2) + ' s long.\nCuts in the footage (start, framing, y where the hair starts; text on the person stays above it): ' + c.shots.map(s => s.t0.toFixed(2) + ' ' + s.kind + (s.hair ? ' hair ' + Math.round(s.hair) : '')).join(' | ') + '\nEvery word with its start second:\n' + lines.join('\n') + (job.answers.script ? '\n\nThe person\'s script (spelling of names and numbers):\n' + job.answers.script : '') + (job.answers.notes ? '\n\nWhat the person wants:\n' + job.answers.notes : '')
      + (job.answers.pictures === false ? '\n\nNo pictures will be made for this film: send no images, and build every full-screen block from drawn graphics, your own svg, counters and type.' : '') + (Object.values(job.images || {}).some(i => i.own) ? '\n\nPictures the person gave (use them by id, kind "prop" or "set"): ' + JSON.stringify(Object.entries(job.images).filter(([, i]) => i.own).map(([id, i]) => ({ id, name: i.name, cut_out: i.kind === 'cutout' }))) : '');
  }
  async function withApi(job, signal, cancelled, comments) {
    const a = aiAdapter(), system = await instructions() + await lessonText(STYLE) + '\n\nYou write the storyboard inside the Video Catter app. Answer only by calling save_plan. On-screen text is in Latin letters (Hindi as it is typed in Hinglish), because the style\'s fonts are Latin.';
    const prompt = brief(job) + (comments?.length ? '\n\nThe storyboard now:\n' + JSON.stringify({ images: job.plan.images, blocks: job.plan.blocks }) + '\n\nThe person\'s comments. Apply each one, then fix every other block that breaks the same principle. Send changed_only: true.\n' + JSON.stringify(comments.map(n => ({ note_id: n.id, block: n.block || 'whole film', second: n.time, text: n.text }))) : '\n\nWrite the whole storyboard, from 0 to ' + job.cut.duration.toFixed(2) + '.');
    const convo = a.client.start({ system, tools: [{ name: 'save_plan', description: 'Saves the storyboard, or the changed blocks with changed_only: true.', inputSchema: PLAN }], prompt, signal }); let results = null, saved = null, usage = { input: 0, output: 0 }, replies = []; const first = job.plan ? clone(job.plan) : null;
    for (let k = 0; k < 4; k++) {
      let r; try { r = await convo.next(results); } catch (e) { if (saved && !cancelled()) { log('sim things, second look: ' + e.message); break; } throw e; } if (cancelled()) throw Error('Stopped.'); usage.input += r.usage?.input || 0; usage.output += r.usage?.output || 0; const c = r.calls.find(x => x.name === 'save_plan');
      if (!c) { if (saved) break; if (r.stop === 'refused') throw Error(a.service.company + ' declined to write this storyboard.'); throw Error(a.service.company + (r.stop === 'length' ? ' ran out of room. Try a shorter film or another model.' : ' answered without a storyboard. Try again.')); }
      try {
        const work = { ...job, plan: saved || job.plan }, next = P.check(merge(work, c.args), ctxOf(job)); saved = next.plan; replies = [...replies, ...(Array.isArray(c.args.replies) ? c.args.replies : [])]; job.plan = saved; job.notes_auto = next.notes; send(job, { stage: 'drawing' }); await draw(job, cancelled); const f = faults(job);
        // one look at its own drawing: what the safe zones and the house rules still catch goes back once
        if (!f.length || k >= 2) break; results = [{ id: c.id, name: c.name, text: 'Saved and drawn. The checker found:\n' + f.slice(0, 24).map(n => '- block ' + n.block + ': ' + n.text).join('\n') + '\nFix these with save_plan, changed_only: true, only the blocks you change.' }]; for (const x of r.calls) if (x !== c) results.push({ id: x.id, name: x.name, text: 'Use only the first call.', isError: true }); send(job, { stage: 'planning', second: true });
      } catch (e) { if (cancelled()) throw e; if (saved && job.plan !== saved) job.plan = saved; results = [{ id: c.id, name: c.name, text: 'Not saved: ' + e.message, isError: true }]; }
    }
    if (!saved) { job.plan = first; throw Error('The storyboard could not be made. Try again.'); } job.plan = first; const notes = job.notes_auto; keep(job, saved, notes); note(job, 'Storyboard by ' + a.service.company + ' (' + a.model + '), ' + usage.input + ' + ' + usage.output + ' tokens.'); return replies;
  }
  const answer = (job, replies) => { for (const r of replies || []) { const n = (job.comments || []).find(x => x.id === r.note_id); if (n) { n.reply = text(r.reply, 300); n.status = 'done'; } } };

  // ---------------------------------------------------------------- sounds named on the storyboard
  async function findSound(q) {
    const lib = soundLib(); try { const r = lib?.search({ query: q, kind: 'sfx', maxDuration: 12, limit: 1 })?.[0]; if (r && (r.score || 0) >= 1000) return { name: r.name, file: await lib.resolve(r.id) }; } catch { }
    const list = JSON.parse(await fsp.readFile(path.join(__dirname, '../sfx/catalog.json'), 'utf8')), w = q.toLowerCase().split(/\W+/).filter(x => x.length > 2), AS = { twinkle: 'sparkle', chime: 'sparkle', shimmer: 'shimmer', magic: 'sparkle', cash: 'ding', coin: 'ding', register: 'ding', bell: 'bell', swoosh: 'fast swoosh', impact: 'hit', slam: 'hit', punch: 'hit', stamp: 'thud', tap: 'tap', spring: 'boing', bounce: 'boing', buzzer: 'error', wrong: 'error', correct: 'success', win: 'success', rewind: 'tape', photo: 'camera shutter', typing: 'keyboard typing', clock: 'clock ticking', engine: 'riser', power: 'riser', charge: 'riser' };
    const hit = list.map(x => ({ x, n: w.filter(k => (x.name + ' ' + (x.tags || []).join(' ') + ' ' + (x.category || '')).toLowerCase().includes(k) || (AS[k] && x.name.toLowerCase() === AS[k])).length })).filter(h => h.n).sort((a, b) => b.n - a.n)[0]; if (hit) return { name: hit.x.name, file: path.join(sfxDir, hit.x.file) };
    try { const r = lib?.search({ query: q, kind: 'sfx', maxDuration: 12, limit: 1 })?.[0]; if (r && (r.score || 0) >= 20) return { name: r.name, file: await lib.resolve(r.id) }; } catch { } return null;
  }
  async function musicFile(job) { const m = job.answers.music; if (m === 'file') return job.answers.music_file && fs.existsSync(job.answers.music_file) ? job.answers.music_file : null; const list = await music(), x = list.find(t => t.id === m); return x ? path.join(musicDir, x.file) : null; }

  // ---------------------------------------------------------------- the steps
  const api = {
    isTalk, isStyle: id => id === STYLE, read, music, instructions,
    async list() { let n = []; try { n = await fsp.readdir(root); } catch { } const out = []; for (const id of n) if (isTalk(id)) try { const j = await read(id); out.push({ id, name: j.name, style: STYLE, state: j.state, updated: j.updated, created: j.created, versions: j.versions.length, shape: '9:16', project: j.projectId || null, route: j.answers.ai, seconds: j.cut?.duration || null }); } catch { } return out.sort((a, b) => String(b.updated).localeCompare(String(a.updated))); },
    async start({ files, answers = {}, name }) {
      const src = (Array.isArray(files) ? files : []).filter(f => f && typeof f.path === 'string').slice(0, 40); if (!src.length) throw Error('Add your talking-head video first.'); const tracks = await music(), id = 'talk-' + crypto.randomBytes(5).toString('hex');
      const job = { id, style: STYLE, name: text(name, 60) || text(src[0].name, 60).replace(/\.[a-z0-9]{2,4}$/i, '') || NAME, created: new Date().toISOString(), state: 'cutting', answers: { ai: ['api', 'assistant'].includes(answers.ai) ? answers.ai : noWriter(), cut: answers.cut === 'keep' && src.length === 1 ? 'keep' : 'clean', script: text(answers.script, 12000), notes: text(answers.notes, 2000), music: answers.music === 'file' && answers.music_file ? 'file' : tracks.some(t => t.id === answers.music) ? answers.music : answers.music === 'none' ? 'none' : (tracks.find(t => t.name === 'Make Funk') || tracks[0])?.id || 'none', music_file: answers.music === 'file' ? String(answers.music_file || '') : '', effects: answers.effects !== false, pictures: answers.pictures !== false, colour: answers.colour !== false, voice: answers.voice !== false }, source: src.map(f => ({ path: f.path, name: text(f.name || path.basename(f.path), 120), ...(Array.isArray(f.words) ? { words: f.words } : {}) })), cut: null, plan: null, plan_approved: false, boards: [], images: {}, comments: [], versions: [], projectId: null };
      await fsp.mkdir(path.join(folder(id), 'images'), { recursive: true }); for (const f of (answers.own || []).slice(0, 20)) { await write(job); try { await api.addImage(id, { file: f, own: true }); } catch (e) { log('sim things picture: ' + e.message); } } note(job, 'Film started.'); await write(job); send(job, { stage: 'created' }); return job;
    },
    // the cut, then the storyboard (an assistant writes its own with save_plan)
    async prepare(id, { recut = false } = {}) {
      const job = await read(id); return guard(id, 'preparing', async (signal, cancelled) => {
        try {
          if (!job.cut || recut) { job.state = 'cutting'; await write(job); await makeCut(job, signal, cancelled); if (recut) { job.plan = null; job.boards = []; } }
          if (job.answers.ai === 'assistant') { job.state = 'planning'; await write(job); send(job, { stage: 'planning' }); if (!job.plan) setTimeout(() => autoWrite(id).catch(() => { }), 0); return job; }
          if (!job.plan) { job.state = 'planning'; await write(job); send(job, { stage: 'planning' }); if (job.answers.ai === 'api') await withApi(job, signal, cancelled); else { const r = P.check(P.rules(ctxOf(job)), ctxOf(job)); keep(job, r.plan, r.notes); note(job, 'Storyboard made by the style rules.'); } }
          send(job, { stage: 'drawing' }); await draw(job, cancelled); if (cancelled()) throw Error('Stopped.'); job.error = null; job.state = 'plan ready'; await write(job); send(job, { stage: 'plan ready' }); autoPictures(id, true); return job;
        } catch (e) { job.error = cancelled() ? 'Stopped.' : String(e.message).slice(0, 300); if (!job.plan) job.state = job.cut ? 'planning' : 'cutting'; await write(job); send(job, { stage: 'failed' }); throw e; }
      });
    },
    async savePlan(id, plan, from = 'assistant') {
      const job = await read(id); if (!job.cut) throw Error('The cut is not ready yet. Call get_style_job again in a minute.'); return guard(id, 'saving', async (signal, cancelled) => {
        const r = P.check(merge(job, plan), ctxOf(job)); keep(job, r.plan, r.notes); answer(job, plan.replies); await draw(job, cancelled); note(job, 'Storyboard saved by the ' + from + '.'); await write(job); send(job, { stage: 'plan ready' }); autoPictures(id, true); return job;
      });
    },
    // the person's own change to one block
    async setBlock(id, blockId, changes) {
      const job = await read(id), c = changes && typeof changes === 'object' ? changes : {}, plan = clone(job.plan), b = plan?.blocks.find(x => x.id === blockId); if (!b) throw Error('That block is gone.');
      if (c.remove) { if (plan.blocks.length < 2) throw Error('A film needs a block.'); plan.blocks.splice(plan.blocks.indexOf(b), 1); } else { for (const [eid, t] of Object.entries(c.texts || {})) { const e = b.els.find(x => x.id === eid); if (!e) continue; if (e.kind === 'text') { if (text(t, 90)) e.text = text(t, 90); else b.els.splice(b.els.indexOf(e), 1); } else if (e.kind === 'count' && Number.isFinite(+String(t).replace(/,/g, ''))) e.to = +String(t).replace(/,/g, ''); } for (const [eid, w] of Object.entries(c.words || {})) { const e = b.els.find(x => x.id === eid), v = text(w?.value, 120); if (!e) continue; if (e.kind === 'graphic' && LAYERS.words(e.with).some(x => x.key === w.key)) e.with[w.key] = v; else if (e.kind === 'svg' && Number.isInteger(w?.key)) e.svg = LAYERS.setSvgWord(e.svg, w.key, v || ' '); }
      // moved, sized or turned on the preview: kept exactly there, with any path it follows
      for (const [eid, m] of Object.entries(c.move || {})) { const e = b.els.find(x => x.id === eid), n = (v, d, lo, hi) => v != null && Number.isFinite(+v) ? Math.max(lo, Math.min(hi, r2(+v))) : d; if (!e || !m || typeof m !== 'object') continue; const x = n(m.x, e.x, -700, 1780), y = n(m.y, e.y, -700, 2600), dx = x - e.x, dy = y - e.y; for (const k of e.move || []) { if (k.x != null) k.x = r2(k.x + dx); if (k.y != null) k.y = r2(k.y + dy); } e.x = x; e.y = y; if (['text', 'count'].includes(e.kind)) e.size = Math.round(n(m.size, e.size, 30, 420)); else e.w = Math.round(n(m.w, e.w, 40, 2400)); e.hand = true; }
      if (c.drop != null && b.els.some(x => x.id === c.drop)) b.els = b.els.filter(x => x.id !== c.drop);
      for (const k of Object.keys(c)) if (!['texts', 'words', 'move', 'drop', 'remove', 'id'].includes(k)) b[k] = c[k]; } return api.savePlan(id, plan, 'person');
    },
    async undo(id) { const job = await read(id), last = job.boards?.pop(); if (!last) throw Error('There is no earlier storyboard.'); return guard(id, 'saving', async (s, cancelled) => { job.plan = last.plan; job.notes_auto = []; job.plan_approved = false; job.changed = []; await draw(job, cancelled); await write(job); send(job, { stage: 'plan ready' }); return job; }); },
    async approve(id, yes = true) { const job = await read(id); if (!job.plan) throw Error('There is no storyboard yet.'); job.plan_approved = !!yes; job.state = yes ? 'plan approved' : 'plan ready'; note(job, yes ? 'Storyboard approved.' : 'Storyboard sent back.'); await write(job); send(job, { stage: job.state }); return job; },
    async addImage(id, { image, file, data, mime, name, credit, own = false, cutout = 'auto' }) {
      const job = await read(id), want = image ? job.plan?.images.find(m => m.id === image) : null; if (image && !want && !job.images[image]) throw Error('The storyboard has no picture called "' + text(image, 40) + '". It has: ' + (job.plan?.images || []).map(m => m.id).join(', ')); if (Object.keys(job.images).length >= 80) throw Error('This film already has 80 pictures.');
      const key = image || 'own-' + crypto.randomBytes(3).toString('hex'), stem = key + '-' + crypto.randomBytes(2).toString('hex'), dirI = path.join(folder(id), 'images'); await fsp.mkdir(dirI, { recursive: true }); let input = file;
      if (!input) { const buf = Buffer.from(String(data || ''), 'base64'); if (buf.length < 100) throw Error('Give the picture as a file path or as base64 data.'); if (buf.length > 20e6) throw Error('That picture is larger than 20 MB.'); input = path.join(dirI, stem + '-upload.' + (/png/.test(mime || '') ? 'png' : /webp/.test(mime || '') ? 'webp' : 'jpg')); await fsp.writeFile(input, buf); }
      const whole = want && ['set', 'archive'].includes(want.kind), lift = !whole && (cutout === 'lift' || want?.kind === 'cast') && liftBin && fs.existsSync(liftBin); let r;
      try { r = await preparePicture({ sharp, input, folder: dirI, id: stem, mode: whole || cutout === 'photo' ? 'photo' : lift && cutout === 'lift' ? 'lift' : 'auto', liftBin }); if (r.kind === 'photo' && !whole && cutout !== 'photo' && liftBin && fs.existsSync(liftBin)) r = await preparePicture({ sharp, input, folder: dirI, id: stem, mode: 'lift', liftBin }).catch(() => r); } catch (e) { throw Error(String(e.message).slice(0, 200)); }
      if (whole && want.kind === 'archive') { const t = r.file + '.grey.png'; await sharp(r.file).greyscale().png().toFile(t); await fsp.rename(t, r.file); }
      job.images[key] = { file: path.basename(r.file), name: text(name || want?.name || path.basename(file || key), 80), kind: r.kind, width: r.width, height: r.height, credit: text(credit, 300), hash: hash(crypto.createHash('sha256').update(await fsp.readFile(r.file)).digest('hex')), ...(own ? { own: true } : {}) };
      await write(job); if (job.plan && !busy) await guard(id, 'drawing', async (s, c) => { await draw(job, c); await write(job); }).catch(e => log('sim things board: ' + e.message)); send(job, { stage: 'image', image: key }); return { image_id: key, kind: r.kind, ...(r.note ? { note: r.note } : {}) };
    },
    missing: job => (job.plan?.images || []).filter(m => !job.images?.[m.id] && job.plan.blocks.some(b => P.pictures(b).includes(m.id))),
    async comment(id, { block, time, text: t }) { const job = await read(id), x = text(t, 1000); if (!x) throw Error('Write the comment first.'); const n = { id: 'c' + crypto.randomBytes(3).toString('hex'), block: job.plan?.blocks.some(b => b.id === block) ? block : null, time: Number.isFinite(+time) && time != null ? r2(+time) : null, text: x, status: 'open', at: new Date().toISOString(), version: job.versions.length || null }; job.comments.push(n); await write(job); send(job, { stage: 'comment' }); return job; },
    async uncomment(id, n) { const job = await read(id); job.comments = job.comments.filter(x => x.id !== n); await write(job); return job; },
    async revise(id) {
      const job = await read(id), open = job.comments.filter(n => n.status === 'open'); if (!open.length) throw Error('Write a comment first.'); if (job.answers.ai === 'assistant') { const list = writer ? await writer.available().catch(() => []) : []; if (!list.length) throw Error('Set up an assistant in Settings > AI and tools first.'); autoWrite(id, true, null, true).catch(e => { writeErr.set(id, String(e?.message || e).slice(0, 300)); send(id, { stage: 'writer' }); }); await new Promise(r => setTimeout(r, 60)); return job; }
      if (job.answers.ai !== 'api') throw Error('Comments are applied by your AI. Connect one, or change the block yourself.');
      return guard(id, 'planning', async (signal, cancelled) => { send(job, { stage: 'planning' }); const r = await withApi(job, signal, cancelled, open); answer(job, r); for (const n of open) if (n.status === 'open') { n.status = 'done'; n.reply = n.reply || 'Applied.'; } await draw(job, cancelled); await write(job); send(job, { stage: 'plan ready' }); autoPictures(id, true); return job; });
    },
    async setAi(id, ai) { const job = await read(id); if (['api', 'assistant', 'local'].includes(ai)) job.answers.ai = ai; return write(job); },

    // ---- film: only blocks that changed are drawn again ----
    async render(id, { only = null, summary = '' } = {}) {
      const job = await read(id); if (!job.plan) throw Error('There is no storyboard yet.'); if (!job.plan_approved) throw Error('The person approves the storyboard in Video Catter first.');
      return guard(id, 'rendering', async (signal, cancelled) => {
        const jf = folder(id), cut = path.join(jf, job.cut.file), plan = clone(job.plan); job.state = 'rendering'; await write(job);
        try {
          const e = engine(job, plan), r = await renderer.render({ ...e, cut, cutKey: job.cut.key, folder: jf, only, progress: d => send(job, d), cancelled }); if (only) { job.state = job.versions.length ? 'review' : 'plan approved'; await write(job); return { rendered: r.rendered }; }
          send(job, { stage: 'sound' }); const extra = []; for (const b of plan.blocks) for (const s of job.answers.effects ? b.sfx || [] : []) { const f = await findSound(s.find).catch(() => null); if (f) extra.push({ ...s, ...f }); else note(job, 'No sound found for "' + s.find + '".'); }
          const sound = await SND.mix({ ffmpeg, cut, duration: job.cut.duration, blocks: e.blocks, extra, music: await musicFile(job), effects: job.answers.effects, sfxDir, folder: path.join(jf, 'sound'), cancelled });
          send(job, { stage: 'joining' }); const n = (job.versions.at(-1)?.n || 0) + 1, vd = path.join(jf, 'versions'), silent = path.join(vd, 'v' + n + '-silent.mp4'), file = path.join(vd, 'v' + n + '.mp4'); await fsp.mkdir(vd, { recursive: true }); await renderer.join(plan.blocks.map(b => r.files[b.id]), silent, cancelled);
          await ff(ffmpeg, ['-i', silent, '-i', sound.master, '-map', '0:v:0', '-map', '1:a:0', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '256k', '-movflags', '+faststart', '-t', job.cut.duration.toFixed(3), file], { cancelled }); await fsp.unlink(silent).catch(() => { });
          job.versions.push({ n, created: new Date().toISOString(), file: 'versions/v' + n + '.mp4', summary: text(summary, 300), plan, keys: r.keys, rendered: r.rendered.length, seconds: job.cut.duration, loudness: sound.loudness, cues: sound.cues, sounds: sound.groups || {}, hasMusic: !!sound.stems.music }); job.state = 'review'; job.error = null; note(job, 'Version ' + n + ': ' + r.rendered.length + ' of ' + plan.blocks.length + ' blocks drawn.'); await write(job); send(job, { stage: 'done', version: n });
          // block files no version and no storyboard uses any more
          const used = new Set([...job.versions.flatMap(v => Object.entries(v.keys || {}).map(([b, k]) => b + '-' + k + '.mp4'))]); for (const f of await fsp.readdir(path.join(jf, 'blocks'))) if (!used.has(f)) await fsp.unlink(path.join(jf, 'blocks', f)).catch(() => { }); return { version: n, seconds: job.cut.duration, rendered: r.rendered, loudness: sound.loudness };
        } catch (e) { job.state = job.versions.length ? 'review' : 'plan approved'; job.error = cancelled() ? null : String(e.message).slice(0, 300); await write(job); send(job, { stage: 'failed' }); throw e; }
      });
    },
    // ---- the editor: the footage as one clip, every word, label, picture and background as a layer over it, and the voice,
    // each block's sounds and the music on their own tracks. Scenes that are the same as last time keep the edits made by hand ----
    async openInEditor(id, { fresh = false } = {}) {
      const job = await read(id), v = job.versions.at(-1); if (!v) throw Error('Make the film first.'); if (!fresh && job.editor?.version === v.n && job.editor.layers) try { await editor('get_project', { project_id: job.editor.project, detail: 'brief' }); return { project_id: job.editor.project, unchanged: true }; } catch { }
      const jf = folder(id), out = path.join(jf, 'editor-v' + v.n); await fsp.mkdir(out, { recursive: true }); const taken = new Set(), named = async (f, n) => { let t, i = 1; do t = path.join(out, (n.replace(/[^\p{L}\p{N} ._-]/gu, '').trim().slice(0, 60) || 'Picture') + (i > 1 ? ' ' + i : '') + path.extname(f)); while (taken.has(t.toLowerCase()) && i++); taken.add(t.toLowerCase()); await fsp.copyFile(f, t); return t; };
      const cutFile = path.join(jf, job.cut.file), clean = path.join(out, ('Footage ' + job.name).replace(/[^\p{L}\p{N} ._-]/gu, '').trim().slice(0, 60) + '.mp4'), late = await videoStart(ffmpeg, cutFile);
      // the same picture and sound, not encoded again: the picture starts at 0 with the sound, and its tone curve is marked the way a browser draws it unchanged, so the footage has the film's colours
      await ff(ffmpeg, [...(late ? ['-itsoffset', (-late).toFixed(3)] : []), '-i', cutFile, '-i', cutFile, '-map', '0:v:0', '-map', '1:a:0', '-c', 'copy', '-color_trc', 'iec61966-2-1', '-bsf:v', 'h264_metadata=transfer_characteristics=13', '-movflags', '+faststart', clean]); taken.add(clean.toLowerCase());
      const cut = await register(clean), pictures = {}, names = {}, files = {}, pics = {}, list = [];
      for (const m of v.plan.images) { const im = job.images?.[m.id], f = im && path.join(jf, 'images', im.file); if (!f || !fs.existsSync(f)) continue; const had = job.editor?.pics?.[im.hash], a = had && known(had.id) ? had : await register(await named(f, im.name || m.id)); pics[im.hash] = a; pictures[m.id] = a.id; names[m.id] = String(im.name || m.id).replace(/[_-]+/g, ' ').replace(/^./, c => c.toUpperCase()).slice(0, 60); files[m.id] = im.file; list.push(a); }
      const keys = Object.fromEntries(v.plan.blocks.map(b => [b.id, crypto.createHash('sha256').update(JSON.stringify([{ ...b, t0: 0, t1: +(b.t1 - b.t0).toFixed(3), line: 0, see: 0, sound: 0, sfx: 0, els: b.els.map(e => ({ ...e, at: +(e.at - b.t0).toFixed(2), until: e.until == null ? null : +(e.until - b.t0).toFixed(2) })) }, [b.picture, ...b.els.map(e => e.image)].filter(Boolean).map(i => files[i])])).digest('hex').slice(0, 16)]));
      const r = await editor('create_draft', { name: (job.name + (v.n > 1 ? ' v' + v.n : '')).slice(0, 60), assets: [cut], style: NAME, canvas: '9:16' }), pid = r.project_id, edits = [], sd = path.join(jf, 'sound');
      if (list.length) await editor('import_media', { project_id: pid, assets: list, add_to_timeline: false });
      const audio = async (f, n, start, role, o = {}) => { if (!fs.existsSync(f)) return; const a = await register(await named(f, n)); await editor('import_media', { project_id: pid, assets: [a], add_to_timeline: false }); edits.push({ action: 'add_audio_clip', asset_id: a.id, start, role, volume: 100, ...o }); };
      await audio(path.join(sd, 'voice.wav'), 'Voice', 0, 'voice'); for (const [b, g] of Object.entries(v.sounds || {})) { const i = v.plan.blocks.findIndex(x => x.id === b); if (i >= 0) await audio(path.join(sd, g.file), 'Sounds ' + String(i + 1).padStart(2, '0') + ' ' + v.plan.blocks[i].name, g.start, 'sfx'); } if (v.hasMusic) await audio(path.join(sd, 'music.wav'), 'Music', 0, 'music');
      if (edits.length) await editor('apply_edits', { project_id: pid, label: 'Voice, sounds and music', edits }); const from = job.editor?.layers && job.editor.project !== pid ? job.editor.project : null, made = await editor('_film_layers', { project_id: pid, plan: v.plan, assets: pictures, names, keys, job: job.id, version: v.n, from });
      // the footage's colour and room noise are checked on the new project and the footage is graded. The voice is already at the rule's level, so no clean-up chain or levelling is added here
      let checks = null; if (basicChecks && (job.answers?.colour !== false || job.answers?.voice !== false)) checks = await basicChecks(pid, { colour: job.answers?.colour !== false, voice: job.answers?.voice !== false, /* 0.21: the footage is graded too (it stayed flat beside the film's colours); the switch on the form turns it off */ grade: true, enhance: false, level: false, voiceFile: cutFile }).catch(() => null);
      job.projectId = pid; job.editor = { project: pid, version: v.n, layers: made.layers, pics }; await write(job); return { project_id: pid, layers: made.layers, tracks: made.tracks, kept_scenes: made.kept_scenes, sounds: Object.keys(v.sounds || {}).length, created: true, checks: checks?.done || [] };
    },
    cancel(id) { if (busy && (!id || busy.id === id)) busy.c.abort(); return true; },
    async rename(id, name) { const job = await read(id); const n = String(name || '').replace(/\s+/g, ' ').trim().slice(0, 60); if (!n) throw Error('Give the film a name.'); job.name = n; await write(job); return true; },
    async duplicate(id) {
      if (busy?.id === id || writingW.has(id)) throw Error('Wait until this film is finished, then copy it.');
      const job = await read(id), nid = 'talk-' + crypto.randomBytes(5).toString('hex'), to = folder(nid); await writing;
      await fsp.cp(folder(id), to, { recursive: true, errorOnExist: true, force: false, mode: fs.constants.COPYFILE_FICLONE });
      try { const copy = JSON.parse(JSON.stringify(job).split(id).join(nid)); copy.id = nid; copy.name = String(job.name || 'Film').slice(0, 54) + ' copy'; copy.projectId = null; copy.editor = null; copy.created = new Date().toISOString(); await write(copy); await writing; }
      catch (e) { cache.delete(nid); await fsp.rm(to, { recursive: true, force: true }); throw e; }
      return nid;
    },
    async remove(id) { if (busy?.id === id) throw Error('Stop it first.'); await fsp.rm(folder(id), { recursive: true, force: true }); cache.delete(id); return true; },
    busy: () => busy && { id: busy.id, stage: busy.stage }, folder
  };

  // ---------------------------------------------------------------- 0.19.1: the storyboard's pictures, made by the image tool the person
  // connected (Generate in Settings), as soon as a storyboard is saved. A character's first picture comes before the pictures that
  // show that character again, which use it as their reference. A picture that fails stays in picture_errors for a person or an
  // assistant to make; it is not tried again on its own.
  const makingP = new Map(), failedP = new Map(), mediaP = new Map();
  const noWriter = () => { throw Error('Connect an AI or your assistant first.'); };
  function autoPictures(id, fresh = false) {
    if (!pictureTool || makingP.has(id)) return; if (fresh) failedP.delete(id); const set = new Set(); makingP.set(id, set); let added = 0;
    (async () => {
      const model = await pictureTool.model().catch(e => { log('sim things pictures: ' + e.message); return null; }); if (!model) return;
      const fails = failedP.get(id) || {}; failedP.set(id, fails);
      for (let round = 0; round < 2; round++) {
        const job = await read(id); if (!job.plan || job.answers.pictures === false) return;
        for (const m of api.missing(job)) if (P.named(m) && !(m.id in fails)) fails[m.id] = 'Named after a person. Rename it to a role first.';
        const left = api.missing(job).filter(m => !(m.id in fails)), now = round ? left : left.filter(m => !m.like || !left.some(x => x.id === m.like));
        for (const m of now) set.add(m.id); if (now.length) send(job, { stage: 'image' });
        const queue = now.slice();
        await Promise.all(Array.from({ length: 3 }, async () => {
          while (queue.length) {
            const m = queue.shift();
            try {
              const ref = m.like ? mediaP.get(id + ':' + m.like) : null, aspects = ['set', 'archive'].includes(m.kind) ? ['9:16', '2:3', '3:4'] : ['2:3', '3:4', '1:1', '9:16'];
              const r = await pictureTool.make({ model, prompt: m.prompt + (ref && model.refs ? ' The same person as in the reference picture: same face, hair and clothes.' : ''), aspects, ref });
              mediaP.set(id + ':' + m.id, r.media); await api.addImage(id, { image: m.id, file: r.file }); added++;
            } catch (e) { fails[m.id] = text(e.message, 200); log('sim things picture ' + m.id + ': ' + e.message); }
            set.delete(m.id); const j = await read(id).catch(() => null); if (j) send(j, { stage: 'image' });
          }
        }));
      }
    })().catch(e => log('sim things pictures: ' + e.message)).finally(async () => {
      makingP.delete(id); const job = await read(id).catch(() => null); if (!job) return;
      // a picture can land while the film is busy: draw the board once more when it is free
      if (added) { for (let k = 0; k < 120 && busy; k++) await new Promise(r => setTimeout(r, 1000)); if (job.plan && !busy) await guard(id, 'drawing', async (sg, c) => { await draw(job, c); await write(job); }).catch(() => { }); }
      send(job, { stage: 'image' }); autoFinish(id).catch(() => { });
    });
  }

  // ---------------------------------------------------------------- what the app's page and an assistant see
  // ---- 0.19.1: a background assistant (src/ai/assistants.cjs) writes the storyboard by itself, so the person copies nothing
  const writingW = new Map(), writeErr = new Map(), stepW = new Map();
  const STEP = { get_style_job: 'Reading your film', get_style: 'Reading the style', get_editing_memory: 'Reading your editing memory', save_plan: 'Saving the storyboard', get_style_view: 'Looking at the storyboard', add_style_image: 'Adding a picture', reply_to_note: 'Answering your notes' };
  // every tool call of the assistant passes through this app's own connector: that is where the live step comes from
  function step(name, a) { const id = a?.job_id && writingW.has(a.job_id) ? a.job_id : writingW.size === 1 ? [...writingW.keys()][0] : null; if (!id) return; const w = stepW.get(id) || { calls: 0 }; stepW.set(id, { ...w, label: STEP[name] || w.label || 'Working', calls: w.calls + 1, since: w.since || Date.now() }); send(id, { stage: 'writer' }); }
  const REVISE = job => 'Open the Video Catter style film ' + job.id + ' (' + String(job.name || '').replace(/[^\p{L}\p{N} ._()-]/gu, '').slice(0, 80) + '): read get_style sim-things and get_style_job, apply my open comments with save_plan (send only the blocks that change, as plan.changed_only), answer each comment with reply_to_note, and fix everything the checker found (the notes in get_style_job), above all a picture named after a person and stretches where the person is off screen. Leave every other block exactly as it is.';
  async function autoWrite(id, manual = false, pick = null, revise = false) {
    if (!writer || writingW.has(id)) return false;
    let job = await read(id).catch(() => null);
    if (!job || !job.cut || job.answers.ai !== 'assistant' || (revise ? !job.plan : !!job.plan)) { if (manual) throw Error('This film does not need a storyboard from an assistant now.'); return false; }
    if (revise && busy) throw Error('This film is busy. Try again in a moment.');
    const list = await writer.available().catch(() => []), who = (list.find(x => x.name === pick) || list[0])?.name;
    if (!who) { if (manual) throw Error('Set up an assistant in Settings > AI and tools first.'); return false; }
    writingW.set(id, who); writeErr.delete(id); stepW.set(id, { label: 'Starting ' + who, calls: 0, since: Date.now(), revise });
    if (!revise) job.writing = who; await write(job).catch(() => { }); send(job, { stage: 'writer' });
    let stopped = false;
    const before = revise ? JSON.stringify(job.plan) : '';
    try { await writer.write(id, job.name, who, revise ? REVISE(job) : null, async () => { const j = await read(id).catch(() => null); return revise ? JSON.stringify(j?.plan) !== before : !!j?.plan; }); } catch (e) { stopped = !!e?.stopped; writeErr.set(id, stopped ? 'Stopped.' : String(e?.message || e).slice(0, 300)); }
    writingW.delete(id); stepW.delete(id); job = await read(id).catch(() => null);
    if (job) { delete job.writing; if (revise) { if (!writeErr.has(id) && JSON.stringify(job.plan) === before) writeErr.set(id, who + ' changed nothing. Try again, or change the frame yourself.'); }
      else if (job.plan) { writeErr.delete(id); job.written_by = who; } else if (!writeErr.has(id)) writeErr.set(id, who + ' stopped without saving a storyboard. Try again.');
      await write(job).catch(() => { }); send(job, { stage: job.plan ? 'plan ready' : 'writer' }); }
    // one automatic second pass when the assistant left a serious checker note (a real person's name, the person hidden)
    if (job?.plan && !revise && !stopped && !writeErr.has(id) && P.serious(job.notes_auto)) { for (let k = 0; k < 90 && busy; k++) await new Promise(r => setTimeout(r, 1000)); await autoWrite(id, false, who, true).catch(e => log('sim things second pass: ' + e.message)); writeErr.delete(id); }
    return true;
  }
  /* films whose assistant was cut off by a quit or a crash start again when the app opens */
  async function resumeWriters() { if (!writer) return; for (const j of await api.list().catch(() => [])) { const job = await read(j.id).catch(() => null); if (job?.writing && !job.plan) autoWrite(j.id, false, job.writing).catch(() => { }); } }
  /* "Approve storyboards automatically" (Settings): once the assistant's storyboard has its pictures, make the film and
     put it in the editor. Only for a storyboard an assistant wrote in this run, never one the person is working on. */
  async function autoFinish(id) {
    if (!writer?.autoApprove || !(await writer.autoApprove().catch(() => false))) return;
    const job = await read(id).catch(() => null); if (!job?.plan || !job.written_by || job.plan_approved || job.versions.length || busy) return;
    try { await api.approve(id, true); await api.render(id); const r = await api.openInEditor(id); send(id, { stage: 'in editor', project_id: r.project_id }); }
    catch (e) { log('sim things auto: ' + e.message); }
  }
  const page = job => ({ ...job, source: job.source.map(s => ({ name: s.name })), missing: api.missing(job).map(m => m.id), faults: faults(job), boards: (job.boards || []).length, engine: job.plan ? P.compile(job.plan, { url: i => job.images?.[i] ? media(job, 'images', job.images[i].file) : null }) : null, versions: job.versions.map(v => ({ n: v.n, created: v.created, file: v.file, summary: v.summary, seconds: v.seconds, rendered: v.rendered, loudness: v.loudness, cues: v.cues.length, blocks: v.plan.blocks.map(b => ({ id: b.id, name: b.name, t0: b.t0 })) })), stale: !!job.versions.length && JSON.stringify(job.versions.at(-1).plan) !== JSON.stringify(job.plan), busy: busy?.id === job.id ? busy.stage : null, making: [...(makingP.get(job.id) || [])], picture_errors: failedP.get(job.id) || {}, pictures_by: makingP.has(job.id) ? 'app' : null, writer: writingW.get(job.id) || null, writer_step: stepW.get(job.id) || null, writer_error: writeErr.get(job.id) || null });
  const media = (job, sub, f) => 'visor://media/styles/' + job.id + '/' + sub + '/' + encodeURIComponent(f);
  const view = job => ({ job_id: job.id, name: job.name, style: STYLE, state: job.state, plan_approved: job.plan_approved, answers: { ...job.answers, music_file: undefined }, cut: job.cut && { seconds: job.cut.duration, notes: job.cut.notes, details: brief(job) }, plan: job.plan, checker: faults(job), pictures: Object.fromEntries(Object.entries(job.images || {}).map(([k, v]) => [k, { name: v.name, kind: v.kind, width: v.width, height: v.height }])), pictures_to_make: api.missing(job), ...(Object.keys(failedP.get(job.id) || {}).length ? { picture_errors: failedP.get(job.id) } : {}), comments: (job.comments || []).filter(n => n.status === 'open').map(n => ({ note_id: n.id, shot_id: n.block, second: n.time, text: n.text })), versions: job.versions.map(v => ({ version: v.n, seconds: v.seconds, summary: v.summary, loudness: v.loudness })), busy: busy?.id === job.id ? busy.stage : undefined,
    next: !job.cut ? (job.error ? 'The cut failed: ' + job.error : 'The app is listening to the footage and cutting it. Call get_style_job again in a minute.') : !job.plan ? 'Read get_style, then write the storyboard with save_plan. Times are seconds on this cut.' : faults(job).length && !job.plan_approved ? 'Fix what the checker found with save_plan (changed_only: true)' + (makingP.has(job.id) ? '. The app is making the pictures with the person\'s image tool.' : ', then make the pictures and add each with add_generated_image (image_id).') : api.missing(job).length ? (makingP.has(job.id) ? 'The app is making the pictures in pictures_to_make with the person\'s image tool. Call get_style_job again in a minute; make a picture yourself only if it is listed in picture_errors.' : 'Make the pictures in pictures_to_make and add each with add_generated_image, with its id as image_id.') : !job.plan_approved ? 'The person approves the storyboard in Video Catter.' : (job.comments || []).some(n => n.status === 'open') ? 'Apply the comments with save_plan (changed_only: true, with replies), then render_film.' : 'Call render_film.' });
  async function execute(name, a, context = {}) {
    switch (name) {
      case 'get_style': return { data: { id: STYLE, name: NAME, shapes: ['9:16'], lengths: 'the length of the footage', needs: 'Talking-head footage: start_style_job with files.', instructions: await instructions() } };
      case 'start_style_job': { const files = []; for (const f of a.files || []) files.push({ path: await allowed(f, context.folders || [], 'video') }); if (!files.length) throw Error('This style edits a talking-head video: give its full path in files.'); const job = await api.start({ files, name: a.name || a.topic, answers: { ai: 'assistant', script: a.script, notes: a.topic, cut: a.keep_cut ? 'keep' : 'clean' } }); api.prepare(job.id).catch(e => log('sim things: ' + e.message)); return { data: view(job) }; }
      case 'get_style_job': return { data: view(await read(a.job_id)) };
      case 'save_plan': return { data: view(await api.savePlan(a.job_id, a.plan || {})) };
      case 'set_shot': { const c = a.changes || {}; return { data: view(await api.setBlock(a.job_id, a.shot_id, c)) }; }
      case 'add_generated_image': { const file = a.file ? await allowed(a.file, context.folders || [], 'picture') : null; return { data: await api.addImage(a.job_id, { image: a.image_id || undefined, own: !a.image_id, file, data: a.data_base64, mime: a.mime_type, name: a.name, credit: a.credit, cutout: a.cutout }) }; }
      case 'render_shot': return { data: await api.render(a.job_id, { only: [a.shot_id] }) };
      case 'render_film': return { data: { ...await api.render(a.job_id), next: 'The film is in Video Catter. Call publish_version with one line about what changed.' } };
      case 'publish_version': { const job = await read(a.job_id), v = job.versions.at(-1); if (!v) throw Error('Render the film first (render_film).'); v.summary = text(a.summary, 300); await write(job); send(job, { stage: 'done', version: v.n }); return { data: { version: v.n } }; }
      case 'get_review_notes': { const job = await read(a.job_id); return { data: { notes: job.comments.filter(n => a.include_closed || n.status === 'open').map(n => ({ note_id: n.id, shot_id: n.block, time: n.time, text: n.text, status: n.status, reply: n.reply })), versions: job.versions.length } }; }
      case 'reply_to_note': { const job = await read(a.job_id), n = job.comments.find(x => x.id === a.note_id); if (!n) throw Error('There is no such comment.'); n.reply = text(a.reply, 300); if (a.resolved !== false) n.status = 'done'; await write(job); send(job, { stage: 'comment' }); return { data: { ok: true } }; }
    } throw Error('Unknown style tool.');
  }
  // ---- the methods the window may call (main.cjs, "styles", method "talk") ----
  const ipc = {
    list: () => api.list(), music: async () => (await music()).map(({ file, ...x }) => x), get: async id => page(await read(String(id))),
    start: async x => { const files = (Array.isArray(x?.assets) ? x.assets : []).map(a => assetFile(a)); return page(await api.start({ files, answers: x.answers || {}, name: x.name })); },
    prepare: async (id, o) => page(await api.prepare(String(id), { recut: o?.recut === true })), savePlan: async (id, p) => page(await api.savePlan(String(id), p, 'person')), setBlock: async (id, b, c) => page(await api.setBlock(String(id), String(b), c)), undo: async id => page(await api.undo(String(id))), approve: async (id, yes) => page(await api.approve(String(id), yes !== false)),
    comment: async (id, c) => page(await api.comment(String(id), c || {})), uncomment: async (id, n) => page(await api.uncomment(String(id), String(n))), revise: async id => page(await api.revise(String(id))), setAi: async (id, ai) => page(await api.setAi(String(id), ai)), render: async id => { await api.render(String(id)); return page(await read(String(id))); },
    openInEditor: (id, o) => api.openInEditor(String(id), { fresh: o?.fresh === true }), cancel: id => api.cancel(id ? String(id) : null), remove: id => api.remove(String(id)), rename: (id, n) => api.rename(String(id), n), duplicate: id => api.duplicate(String(id)), busy: () => api.busy(),
    writer: async () => (writer && await writer.available().catch(() => [])) || [],
    write: async (id, who) => { id = String(id); const job = await read(id), list = writer ? await writer.available().catch(() => []) : []; if (!list.length) throw Error('Set up an assistant in Settings > AI and tools first.'); autoWrite(id, true, typeof who === 'string' ? who : null).catch(() => { }); await new Promise(r => setTimeout(r, 50)); return page(job); },
    stopWriting: id => !!writer?.stop(String(id))
  };
  return { ...api, execute: (name, a, context) => { step(name, a); return execute(name, a, context); }, view, page, ipc, resumeWriters };
}
module.exports = { createTalkHost, STYLE, NAME, unpacked };
