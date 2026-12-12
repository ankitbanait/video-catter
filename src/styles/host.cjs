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

function createStylesHost({ dir, feed, pins, liftBin: appLift, BrowserWindow, ffmpeg, fontsDir, sharp, speechWords, tts = () => null, aiAdapter, register, editor, allowed, notify = () => { }, log = () => { }, fetch }) {
  const packs = createPacks({ dir, feed, pins, fetch, log }), jobs = createJobs({ dir }), renderer = createRenderer({ BrowserWindow, ffmpeg, fontsDir, stylesDir: dir, log });
  let busy = null; // one render or plan at a time: { jobId, stage, controller }
  const send = (jobId, data) => notify({ jobId, ...data });
  const style0 = job => String(job.styleDef?.name || job.style || '').slice(0, 40);
  async function pack(id) { const p = await packs.get(id); if (!p) throw Error('The style "' + id + '" is not downloaded yet. Download it in Styles first.'); return p; }
  async function styleOf(job) { return (await pack(job.style)).style; }
  const shotsOf = job => job.plan?.shots || [];
  async function stepLog(job, text) { job.log = [...(job.log || []).slice(-60), { at: new Date().toISOString(), text }]; }

  // ---- voice ----
  const run = (bin, args, timeout = 120000) => new Promise((resolve, reject) => execFile(bin, args, { timeout }, (e, so, se) => e ? reject(Object.assign(e, { stderr: String(se) })) : resolve(String(so))));
  async function voices() {
    // 0.15.5: other systems use the same computer voices as Generate voiceover in the editor (Windows speech)
    if (process.platform !== 'darwin') { try { const t = tts(); return t ? (await t.voices()).filter(v => /^(en|hi)-/i.test(v.lang)).map(v => ({ name: v.name, lang: v.lang.replace('-', '_') })) : []; } catch { return []; } }
    try { return (await run('/usr/bin/say', ['-v', '?'], 15000)).split('\n').map(l => /^(.+?)\s{2,}([a-z]{2}_[A-Z]{2,3})\s+#/.exec(l)).filter(Boolean).map(m => ({ name: m[1].trim(), lang: m[2] })).filter(v => /^(en|hi)_/.test(v.lang)); } catch { return []; }
  }
  async function makeVoice(job, folder) {
    const a = job.answers, script = shotsOf(job).map(s => s.line).join(' ');
    const vdir = path.join(folder, 'voice'); await fsp.mkdir(vdir, { recursive: true });
    const key = crypto.createHash('sha256').update(JSON.stringify([a.narration, a.voice, a.voice_file, script])).digest('hex').slice(0, 12);
    const wav = path.join(vdir, 'voice-' + key + '.wav'), wordsFile = path.join(vdir, 'words-' + key + '.json');
    if (fs.existsSync(wav) && fs.existsSync(wordsFile)) return { wav, words: JSON.parse(await fsp.readFile(wordsFile, 'utf8')) };
    if (a.narration === 'mac') {
      if (process.platform !== 'darwin') {
        const t = tts(); if (!t) throw Error('The computer voice is not ready yet. Try again in a moment.');
        const list = await t.voices(), v = list.find(x => x.name === a.voice) || list.find(x => /^en-IN/i.test(x.lang)) || list.find(x => /^en-/i.test(x.lang)) || list[0];
        if (!v) throw Error('This computer has no speaking voices installed. Choose "My recording" or "No narration".');
        const m4a = await t.speak({ text: script.slice(0, 5000), voice: v.name, rate: 180 });
        try { await require('./render.cjs').ff(ffmpeg, ['-i', m4a, '-ar', '48000', '-ac', '2', wav]); } finally { await fsp.unlink(m4a).catch(() => { }); }
        const words = await speechWords(wav); await fsp.writeFile(wordsFile, JSON.stringify(words)); return { wav, words };
      }
      const txt = path.join(vdir, 'script.txt'), aiff = path.join(vdir, 'voice.aiff'); await fsp.writeFile(txt, script);
      await run('/usr/bin/say', [...(a.voice ? ['-v', a.voice] : []), '-o', aiff, '-f', txt]);
      await require('./render.cjs').ff(ffmpeg, ['-i', aiff, '-ar', '48000', '-ac', '2', wav]); await fsp.unlink(aiff).catch(() => { });
    } else if (a.narration === 'file') {
      if (!a.voice_file || !fs.existsSync(a.voice_file)) throw Error('Choose the recording again: the file is not there.');
      await require('./render.cjs').ff(ffmpeg, ['-i', a.voice_file, '-vn', '-ar', '48000', '-ac', '2', wav]);
    } else return { wav: null, words: [] };
    const words = await speechWords(wav); await fsp.writeFile(wordsFile, JSON.stringify(words));
    return { wav, words };
  }
  async function voiceLength(wav) { if (!wav) return 0; const p = require('../engines/probe.cjs'); try { return (await p.probe(ffmpeg, wav)).duration || 0; } catch { return 0; } }

  // ---- plan with an API key ----
  const PLAN_SCHEMA = { type: 'object', properties: { title: { type: 'string' }, look: { type: 'string' }, shots: { type: 'array', items: { type: 'object', properties: { id: { type: 'string' }, line: { type: 'string' }, word: { type: 'string' }, headline: { type: 'string' }, paper: { type: 'string' }, accent: { type: 'string' }, seconds: { type: 'number' }, images: { type: 'array', items: { type: 'object', properties: { image_id: { type: 'string' }, role: { type: 'string' }, kind: { type: 'string' } } } } }, required: ['line', 'word'] } }, replies: { type: 'array', items: { type: 'object', properties: { note_id: { type: 'string' }, reply: { type: 'string' } } } } }, required: ['shots'] };
  // 0.17 (5.4): each style keeps a small lessons file; accepted corrections go to the AI with every later storyboard
  const lessonFile = id => path.join(dir, 'lessons', String(id).replace(/[^a-z0-9-]/gi, '') + '.json');
  async function lessons(id) { try { const l = JSON.parse(await fsp.readFile(lessonFile(id), 'utf8')); return Array.isArray(l) ? l.filter(x => typeof x === 'string').slice(0, 40) : []; } catch { return []; } }
  async function saveLessons(id, list) {
    if (!Array.isArray(list)) throw Error('Lessons must be a list.');
    const clean = [...new Set(list.map(x => String(x || '').replace(/\s+/g, ' ').trim().slice(0, 200)).filter(Boolean))].slice(0, 40);
    await fsp.mkdir(path.dirname(lessonFile(id)), { recursive: true }); await fsp.writeFile(lessonFile(id), JSON.stringify(clean, null, 1)); return clean;
  }
  const lessonText = async id => { const l = await lessons(id); return l.length ? '\n\nLessons from this person\'s earlier corrections. Follow every one:\n' + l.map(x => '- ' + x).join('\n') : ''; };
  async function planWithApi(job, style, signal, notes) {
    const a = aiAdapter(); const md = await fsp.readFile(path.join((await pack(job.style)).dir, 'STYLE.md'), 'utf8');
    const ans = job.answers, shots = Math.max(2, Math.round(ans.length / 4.2));
    const prompt = notes ? `Here is the current plan of a "${style.name}" film and the person's review notes. Change only what the notes ask for, keep every other shot exactly as it is (same id), and answer each note in "replies" with one sentence about what you changed. Call save_plan once.\nPlan:\n${JSON.stringify(job.plan)}\nShot times (seconds): ${JSON.stringify(Object.fromEntries(Object.entries(job.timing || {}).map(([k, t]) => [k, [t.start, t.end]])))}\nNotes:\n${JSON.stringify(notes.map(n => ({ note_id: n.id, time: n.time, shot_id: n.shot, about: n.target === 'film' ? 'whole film' : 'this shot', text: n.text, has_drawing: !!n.drawing })))}` : `Plan a ${ans.length}-second "${style.name}" film (${ans.look} look, ${ans.shape}).\nTopic: ${ans.topic || '(see script)'}\n${ans.script ? 'Script (use it word for word, split into shots):\n' + ans.script : `Write the narration yourself: about ${Math.round(ans.length * 2.5)} words in ${shots} shots, plain words, one idea per shot, a last line that lands. Only state facts you are sure of; no statistics, quotes or dates you cannot stand behind.`}\nPapers: ${style.palette.papers.join(', ')}. Accents: ${style.palette.accents.join(', ')}.\nThere are no pictures yet, so leave "images" out. Call save_plan once with the whole plan.`;
    const tools = [{ name: 'save_plan', description: 'Saves the plan of the film.', inputSchema: PLAN_SCHEMA }];
    const convo = a.client.start({ system: md + (await lessonText(job.style)) + '\n\nYou are planning inside the Video Catter app. Answer only by calling save_plan.', tools, prompt, signal });
    let results = null;
    for (let turn = 0; turn < 4; turn++) {
      const r = await convo.next(results);
      const call = r.calls.find(c => c.name === 'save_plan');
      if (call) { try { return { plan: jobs.checkPlan(call.args, job, style), replies: Array.isArray(call.args?.replies) ? call.args.replies : [], usage: r.usage, service: a.service.company, model: a.model }; } catch (e) { results = [{ id: call.id, name: call.name, text: 'The plan was not saved: ' + e.message + ' Fix it and call save_plan again.', isError: true }]; continue; } }
      if (r.stop === 'refused') throw Error(a.service.company + ' declined to plan this film. Try a different topic or wording.');
      results = r.calls.map(c => ({ id: c.id, name: c.name, text: 'Only save_plan is available.', isError: true }));
      if (!results.length) throw Error(a.service.company + ' answered without a plan. Try again.');
    }
    throw Error('The plan could not be made. Try again.');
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
    async catalog() { const st = await packs.status(); const inst = st.installed; const local = []; for (const id of Object.keys(inst)) { try { local.push({ id, ...(await pack(id)).style }); } catch { } } return { ...st, styles: local, voices: await voices(), busy: busy && { jobId: busy.jobId, stage: busy.stage } }; },
    async style(id) { const p = await pack(id); return { ...p.style, instructions: await fsp.readFile(path.join(p.dir, 'STYLE.md'), 'utf8'), credits: p.style.credits }; },
    async start({ style, answers, name }) {
      const p = await pack(style);
      const job = await jobs.create({ style, styleVersion: p.style.version, styleDef: p.style, answers, name });
      await stepLog(job, 'Job started (' + job.answers.ai + ').'); await jobs.write(job); send(job.id, { stage: 'created' });
      return job;
    },
    async plan(jobId) {
      const job = await jobs.read(jobId), style = await styleOf(job);
      if (job.answers.ai === 'local') { job.plan = jobs.localPlan(job, style); job.state = 'plan ready'; job.plan_approved = false; await stepLog(job, 'Plan made from the script (' + job.plan.shots.length + ' shots).'); await jobs.write(job); send(jobId, { stage: 'plan ready' }); return job; }
      if (job.answers.ai === 'api') return guard(jobId, 'planning', async signal => {
        send(jobId, { stage: 'planning' });
        const r = await planWithApi(job, style, signal);
        keepBoard(job, r.plan); job.plan = r.plan; job.state = 'plan ready'; job.plan_approved = false; await stepLog(job, `Plan written by ${r.service} (${r.model}), ${r.usage?.input || 0} + ${r.usage?.output || 0} tokens.`); await jobs.write(job); send(jobId, { stage: 'plan ready' }); return job;
      });
      job.state = 'planning'; await jobs.write(job); return job; // the assistant writes it with save_plan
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
    async render(jobId, { only } = {}) {
      const job = await jobs.read(jobId), p = await pack(job.style);
      if (!job.plan) throw Error('There is no plan yet.');
      if (!job.plan_approved) throw Error('The plan is waiting for approval in Video Catter. Ask the person to approve it first.');
      return guard(jobId, 'rendering', async (signal, cancelled) => {
        const folder = jobs.folder(jobId), prev = job.state; job.state = 'rendering'; job.progress = { stage: 'voice' }; await jobs.write(job);
        try {
          send(jobId, { stage: 'voice' });
          const voice = await makeVoice(job, folder), length = await voiceLength(voice.wav);
          const timing = jobs.timeShots(job, voice.words, length);
          const r = await renderer.render({ job, timing, pack: p, voiceFile: voice.wav, folder, fps: p.style.engine?.fps || 30, only, cancelled, progress: x => { job.progress = x; send(jobId, x); } });
          job.timing = timing; job.lastRender = { keys: r.keys, file: r.file || null, duration: r.duration || null, voice: voice.wav, at: new Date().toISOString(), warnings: r.warnings || [] };
          job.state = only ? prev : 'review'; job.progress = null; await stepLog(job, only ? 'Rendered ' + r.rendered.length + ' shot(s).' : 'Film rendered (' + r.rendered.length + ' of ' + job.plan.shots.length + ' shots drawn again).'); await jobs.write(job);
          send(jobId, { stage: 'rendered', rendered: r.rendered });
          return { rendered: r.rendered, file: r.file || null, duration: r.duration || null, warnings: r.warnings || [] };
        } catch (e) { job.state = prev === 'rendering' ? 'plan approved' : prev; job.progress = null; await stepLog(job, 'Render stopped: ' + e.message); await jobs.write(job); send(jobId, { stage: 'failed', error: e.message }); throw e; }
      });
    },
    // The working render becomes the next version in the review room.
    async publish(jobId, summary = '') {
      const job = await jobs.read(jobId); if (!job.lastRender?.file || !fs.existsSync(job.lastRender.file)) throw Error('Render the film first (render_film).');
      const n = job.versions.length + 1, file = path.join(jobs.folder(jobId), 'versions', 'v' + n + '.mp4'); await fsp.mkdir(path.dirname(file), { recursive: true });
      await fsp.copyFile(job.lastRender.file, file);
      const prev = job.versions.at(-1), changed = job.plan.shots.filter(s => !prev || prev.keys?.[s.id] !== job.lastRender.keys[s.id]).map(s => s.id);
      job.versions.push({ n, file, created: new Date().toISOString(), summary: String(summary).slice(0, 500), keys: job.lastRender.keys, timing: job.timing, shots: job.plan.shots.map(s => ({ id: s.id, word: s.word, line: s.line })), changed, duration: job.lastRender.duration });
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
      const job = await jobs.read(jobId), style = await styleOf(job), list = Object.entries(job.comments || {});
      if (!list.length) throw Error('Write a comment on a frame first.');
      if (job.answers.ai === 'local') throw Error('Regenerating needs an AI. Connect one in Settings > AI and tools, or change the frames by hand.');
      if (job.answers.ai === 'assistant') { job.state = 'planning'; await jobs.write(job); send(jobId, { stage: 'planning' }); return job; }
      return guard(jobId, 'planning', async signal => {
        send(jobId, { stage: 'planning' });
        const notes = list.map(([shot, text], i) => ({ id: 'c' + i, time: job.timing?.[shot]?.start || 0, shot: shot === 'film' ? null : shot, target: shot === 'film' ? 'film' : 'shot', text }));
        const r = await planWithApi(job, style, signal, notes);
        keepBoard(job, r.plan); job.plan = r.plan; job.comments = {}; job.state = 'plan ready'; job.plan_approved = false;
        job.lastReplies = r.replies.slice(0, 40).map(x => ({ text: String(x?.reply || x?.text || '').slice(0, 300) })).filter(x => x.text);
        await stepLog(job, `Storyboard v${(job.storyboards || []).length + 1} written by ${r.service} from ${list.length} comment(s).`); await jobs.write(job); send(jobId, { stage: 'plan ready' }); return job;
      });
    },
    async openInEditor(jobId) {
      const job = await jobs.read(jobId), v = job.versions.find(x => x.n === job.approvedVersion) || job.versions.at(-1); if (!v) throw Error('There is no version yet.');
      const folder = path.join(jobs.folder(jobId), 'editor-v' + v.n);
      const files = await renderer.splitShots({ file: v.file, job: { ...job, plan: { ...job.plan, shots: v.shots.map(s => ({ ...s, ...job.plan.shots.find(x => x.id === s.id) })) } }, timing: v.timing, folder });
      const assets = []; for (const f of files) assets.push(await register(f));
      const r = await editor('create_draft', { name: (job.plan?.title || job.name).slice(0, 60), assets, style: style0(job) });
      job.projectId = r.project_id; await jobs.write(job); return { project_id: r.project_id, clips: files.length };
    },
    cancel(jobId) { if (busy && (!jobId || busy.jobId === jobId)) { busy.controller.abort(); return true; } return false; },
    busy: () => busy && { jobId: busy.jobId, stage: busy.stage },
    async remove(jobId) { if (busy?.jobId === jobId) throw Error('Stop it first.'); const f = jobs.folder(jobId); await fsp.rm(f, { recursive: true, force: true }); return true; },
    async get(jobId) { return jobs.read(jobId); },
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
      case 'start_style_job': { const job = await api.start({ style: args.style_id, name: args.name, answers: { topic: args.topic, script: args.script, length: args.length, shape: args.shape, look: args.look, narration: args.narration || 'mac', voice: args.voice, captions: args.captions, ai: 'assistant' } }); return { data: view(job) }; }
      case 'save_plan': { const job = await api.savePlan(args.job_id, args.plan); return { data: { ...view(job), next: 'The person now reviews the plan in Video Catter. Call get_style_job to see when it is approved.' } }; }
      case 'add_generated_image': {
        let file = null; if (args.file) file = await allowed(args.file, context.folders || [], 'picture');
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
  return { ...api, execute, view };
}
module.exports = { createStylesHost };
