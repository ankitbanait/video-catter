'use strict';
// Round 4, Phase J (section 13.4): one job model for both routes (an assistant over MCP, or the app with an
// API key). A job keeps the answers, the plan, the pictures, the voice timing, the renders, every version and
// every review note in its own folder, so nothing is lost if the app closes.
//   <styles>/jobs/<job id>/job.json   images/   voice/   shots/   versions/
const fsp = require('node:fs/promises'), path = require('node:path'), crypto = require('node:crypto');
const STATES = ['questions', 'planning', 'plan ready', 'plan approved', 'rendering', 'review', 'approved'];
const HEX = /^#[0-9a-fA-F]{6}$/;
const clean = (s, max) => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const STOP = new Set('the a an and or but of to in on at for with from by is are was were be been it its this that these those as into than then so if not no yes you your we our they their he she his her i me my can will just very more most less how why what when where who which there here have has had do does did about over under after before up down out all any each every one two three'.split(' '));
const norm = s => String(s).toLowerCase().replace(/[^\p{L}\p{N}']/gu, '');

function createJobs({ dir }) {
  const root = path.join(dir, 'jobs');
  const folder = id => { if (!/^[a-z0-9-]{8,40}$/.test(String(id || ''))) throw Error('That is not a style job id.'); return path.join(root, id); };
  const cache = new Map();
  let writing = Promise.resolve();
  async function read(id) {
    if (cache.has(id)) return cache.get(id);
    let j; try { j = JSON.parse(await fsp.readFile(path.join(folder(id), 'job.json'), 'utf8')); } catch { throw Error('There is no style job ' + id + '.'); }
    cache.set(id, j); return j;
  }
  async function write(job) {
    job.updated = new Date().toISOString(); cache.set(job.id, job);
    const f = path.join(folder(job.id), 'job.json'), t = f + '.' + crypto.randomUUID() + '.tmp';
    writing = writing.then(async () => { await fsp.mkdir(path.dirname(f), { recursive: true }); await fsp.writeFile(t, JSON.stringify(job, null, 1)); await fsp.rename(t, f); }, () => { });
    await writing; return job;
  }
  async function list() {
    let names = []; try { names = await fsp.readdir(root); } catch { }
    const out = []; for (const n of names) { try { const j = await read(n); out.push(summary(j)); } catch { } }
    return out.sort((a, b) => String(b.updated).localeCompare(String(a.updated)));
  }
  function summary(j) { return { id: j.id, name: j.name, style: j.style, state: j.state, updated: j.updated, created: j.created, versions: j.versions.length, approved: j.approvedVersion || null, shape: j.answers.shape, route: j.answers.ai, open_notes: j.notes.filter(n => n.status === 'open').length }; }

  function answersFrom(input, style) {
    const d = style.questions || {}, a = { ...d, ...(input || {}) };
    const lengths = style.lengths || [20, 40, 60, 120], shapes = style.shapes || ['9:16', '16:9', '1:1'], looks = (style.looks || []).map(l => l.id);
    const out = {
      topic: clean(a.topic, 200), script: String(a.script || '').replace(/\r/g, '').trim().slice(0, 6000),
      length: lengths.includes(+a.length) ? +a.length : d.length || 40, shape: shapes.includes(a.shape) ? a.shape : d.shape || shapes[0],
      look: looks.includes(a.look) ? a.look : d.look || looks[0], narration: ['mac', 'file', 'none'].includes(a.narration) ? a.narration : 'none',
      voice: clean(a.voice, 60), voice_file: a.narration === 'file' ? String(a.voice_file || '') : '', captions: a.captions !== false && a.captions !== 'false',
      ai: ['assistant', 'api', 'local'].includes(a.ai) ? a.ai : 'assistant'
    };
    if (!out.topic && !out.script) throw Error('Give a topic or paste a script.');
    if (out.ai === 'local' && !out.script) throw Error('Without an AI, paste the script: each sentence becomes a shot.');
    return out;
  }
  async function create({ style, styleVersion, answers, name, styleDef }) {
    const id = 'job-' + crypto.randomBytes(5).toString('hex');
    const a = answersFrom(answers, styleDef);
    const job = { id, name: clean(name, 60) || clean(a.topic || a.script.split(/[.!?]/)[0], 50) || 'Style film', style, styleVersion, created: new Date().toISOString(), updated: null, answers: a, state: 'planning', plan: null, plan_approved: false, images: {}, timing: null, versions: [], notes: [], progress: null, credits: [], approvedVersion: null, projectId: null, seed: 1 + crypto.randomInt(9999), log: [] };
    await fsp.mkdir(path.join(folder(id), 'images'), { recursive: true });
    return write(job);
  }

  // Checks a plan from an assistant, an API model or the local planner, and gives every shot an id.
  function checkPlan(plan, job, style) {
    const lim = style.limits || {}, [minShots, maxShots] = lim.shots || [2, 30];
    if (!plan || typeof plan !== 'object' || !Array.isArray(plan.shots)) throw Error('The plan needs a "shots" list.');
    if (plan.shots.length < minShots || plan.shots.length > maxShots) throw Error(`The plan needs ${minShots} to ${maxShots} shots (it has ${plan.shots.length}).`);
    const looks = (style.looks || []).map(l => l.id);
    const old = new Map((job.plan?.shots || []).map(s => [s.id, s]));
    const shots = plan.shots.map((s, i) => {
      if (!s || typeof s !== 'object') throw Error(`Shot ${i + 1} is not an object.`);
      const line = clean(s.line, lim.line || 220), word = clean(s.word, lim.word || 14);
      if (!line) throw Error(`Shot ${i + 1} needs a "line" (what is said in it).`);
      if (!word) throw Error(`Shot ${i + 1} needs a "word" (1 or 2 words from its line, at most ${lim.word || 14} letters).`);
      const images = (Array.isArray(s.images) ? s.images : []).slice(0, lim.imagesPerShot || 4).map((im, k) => {
        const imageId = typeof im === 'string' ? im : im?.image_id;
        if (!job.images[imageId]) throw Error(`Shot ${i + 1} uses picture "${imageId}", which was not added. Add it with add_generated_image first.`);
        return { image_id: imageId, role: im?.role === 'hero' || (k === 0 && im?.role !== 'prop') ? 'hero' : 'prop', kind: im?.kind === 'photo' ? 'photo' : im?.kind === 'cutout' ? 'cutout' : job.images[imageId].kind || 'cutout' };
      });
      if (images.filter(x => x.role === 'hero').length > 1) throw Error(`Shot ${i + 1} has more than one hero picture.`);
      const id = typeof s.id === 'string' && /^shot-[a-z0-9]{4,12}$/.test(s.id) && old.has(s.id) ? s.id : 'shot-' + crypto.randomBytes(3).toString('hex');
      const out = { id, line, word, headline: clean(s.headline, lim.headline || 40), images };
      if (HEX.test(s.paper || '')) out.paper = s.paper; if (HEX.test(s.accent || '')) out.accent = s.accent;
      if (s.shape === 'circle' || s.shape === 'half') out.shape = s.shape;
      if (Number.isFinite(+s.seconds) && +s.seconds >= 1.5 && +s.seconds <= 20) out.seconds = +s.seconds;
      return out;
    });
    return { title: clean(plan.title, 80) || job.name, look: looks.includes(plan.look) ? plan.look : job.answers.look, shots };
  }

  // The plan without any AI: each sentence (or two short ones) is a shot; its key word is the longest
  // word that is not a small joining word.
  function localPlan(job, style) {
    const sentences = job.answers.script.replace(/\n+/g, ' ').match(/[^.!?]+[.!?]*/g)?.map(s => s.trim()).filter(Boolean) || [];
    const shots = []; let cur = '';
    for (const s of sentences) { cur = cur ? cur + ' ' + s : s; if (cur.split(/\s+/).length >= 7) { shots.push(cur); cur = ''; } }
    if (cur) { if (shots.length && cur.split(/\s+/).length < 4) shots[shots.length - 1] += ' ' + cur; else shots.push(cur); }
    while (shots.length < 2 && shots.length) { const w = shots[0].split(/\s+/); if (w.length < 4) break; const h = Math.ceil(w.length / 2); shots.splice(0, 1, w.slice(0, h).join(' '), w.slice(h).join(' ')); }
    const papers = style.palette?.papers || [], accents = style.palette?.accents || [];
    const per = job.answers.length / Math.max(1, shots.length);
    return checkPlan({ title: job.name, look: job.answers.look, shots: shots.map((line, i) => {
      const words = line.split(/\s+/).map(w => w.replace(/[^\p{L}\p{N}'-]/gu, '')).filter(Boolean);
      const key = words.filter(w => !STOP.has(w.toLowerCase())).sort((a, b) => b.length - a.length || words.indexOf(a) - words.indexOf(b))[0] || words[0] || 'NOTE';
      return { line, word: key.toUpperCase().slice(0, 14), paper: papers[i % papers.length], accent: accents[i % accents.length], seconds: Math.max(2, Math.min(8, per)) };
    }) }, job, style);
  }

  // Shot times. With a voice: the transcript words are matched to the shot lines in order; a shot starts
  // when its first word is spoken and its word lands when it is said. Without: each shot gets its seconds.
  function timeShots(job, words, voiceLength) {
    const shots = job.plan.shots, out = {};
    if (!words || !words.length) {
      let t = 0; const per = job.answers.length / shots.length;
      shots.forEach((s, i) => { const d = s.seconds || Math.max(2, per); out[s.id] = { start: +t.toFixed(3), end: +(t + d).toFixed(3), wordAt: +(t + Math.min(d * 0.4, 1.4)).toFixed(3), words: [] }; t += d; });
      return out;
    }
    const tw = words.map(w => ({ ...w, n: norm(w.text) }));
    let j = 0;
    shots.forEach((s, i) => {
      const mine = s.line.split(/\s+/).map(norm).filter(Boolean);
      // find where this shot's first word is, a little way ahead
      let start = j;
      for (let k = j; k < Math.min(tw.length, j + 6); k++) if (tw[k].n === mine[0]) { start = k; break; }
      const count = Math.max(1, Math.round(mine.length * (tw.length / Math.max(1, shots.reduce((a, x) => a + x.line.split(/\s+/).length, 0)))));
      let end = i === shots.length - 1 ? tw.length : Math.min(tw.length, start + count);
      // move the end to where the next shot's first word is, if it is close
      if (i < shots.length - 1) { const next = norm(shots[i + 1].line.split(/\s+/)[0]); for (let k = Math.max(start + 1, end - 3); k < Math.min(tw.length, end + 4); k++) if (tw[k].n === next) { end = k; break; } }
      out[s.id] = { first: start, last: Math.max(start, end - 1) }; j = end;
    });
    const list = shots.map(s => out[s.id]), total = voiceLength || (tw.at(-1).end + 0.7);
    shots.forEach((s, i) => {
      const r = list[i], ws = tw.slice(r.first, r.last + 1).map(({ text, start, end }) => ({ text, start, end }));
      // Captions show the script's own spelling ("colour", not the recogniser's "color") when the words line up.
      const own = s.line.split(/\s+/).filter(Boolean);
      if (own.length === ws.length) ws.forEach((w, k) => { w.text = own[k]; });
      const start = i === 0 ? 0 : Math.max(0, (tw[r.first]?.start ?? 0) - 0.15);
      const key = norm(s.word.split(/\s+/)[0]), hit = ws.find(w => norm(w.text) === key || norm(w.text).startsWith(key.slice(0, 5)));
      out[s.id] = { start: +start.toFixed(3), words: ws, wordAt: +(hit ? hit.start : (ws[Math.floor(ws.length * 0.4)]?.start ?? start + 0.8)).toFixed(3) };
    });
    shots.forEach((s, i) => { out[s.id].end = i < shots.length - 1 ? out[shots[i + 1].id].start : +(Math.max(total, (tw.at(-1)?.end || 0) + 0.7)).toFixed(3); if (out[s.id].end - out[s.id].start < 1.2) out[s.id].end = out[s.id].start + 1.2; });
    // keep shots back to back after the minimum length
    for (let i = 1; i < shots.length; i++) { const p = out[shots[i - 1].id], c = out[shots[i].id]; if (c.start < p.end) { const d = p.end - c.start; c.start = p.end; c.end = Math.max(c.end, c.start + 1.2); c.wordAt = Math.max(c.wordAt, c.start + 0.3); void d; } }
    return out;
  }

  function addNote(job, n) {
    const text = clean(n.text, 1000); if (!text) throw Error('Write the note first.');
    const version = Number.isInteger(n.version) ? n.version : job.versions.length;
    const svg = typeof n.drawing === 'string' && n.drawing.length < 60000 && /^<svg[\s>]/.test(n.drawing) && !/<script|on\w+=|href=|xlink:/i.test(n.drawing) ? n.drawing : null;
    const note = { id: 'note-' + crypto.randomBytes(3).toString('hex'), version, time: Math.max(0, +n.time || 0), shot: n.shot || null, target: n.target === 'film' ? 'film' : 'shot', text, drawing: svg, status: 'open', replies: [], created: new Date().toISOString() };
    job.notes.push(note); return note;
  }
  return { root, folder, read, write, list, summary, create, checkPlan, localPlan, timeShots, addNote, answersFrom, STATES };
}
module.exports = { createJobs, norm };
