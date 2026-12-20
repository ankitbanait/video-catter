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
  function summary(j) { return { id: j.id, name: j.name, style: j.style, state: j.state, updated: j.updated, created: j.created, versions: j.versions.length, approved: j.approvedVersion || null, shape: j.answers.shape, project: j.projectId || null, route: j.answers.ai, open_notes: j.notes.filter(n => n.status === 'open').length }; }

  function answersFrom(input, style) {
    const d = style.questions || {}, a = { ...d, ...(input || {}) };
    const lengths = style.lengths || [20, 40, 60, 120], shapes = style.shapes || ['9:16', '16:9', '1:1'], looks = (style.looks || []).map(l => l.id);
    const out = {
      topic: clean(a.topic, 200),
      /* 0.19: speaker labels ("VO:", "Narrator:") are directions, not words to read aloud */
      script: String(a.script || '').replace(/\r/g, '').replace(/^[ \t]*(?:V\.?\s?O\.?|voice[ -]?over|narrator|narration|speaker(?: \d)?|host)[ \t]*[:\-][ \t]*/gim, '').replace(/^[ \t]*[\u2026.]{1,3}[ \t]*/gm, '').replace(/\n{3,}/g, '\n\n').trim().slice(0, 6000),
      length: lengths.includes(+a.length) ? +a.length : (Number.isFinite(+a.length) && +a.length >= 10 && +a.length <= 180 ? Math.round(+a.length) : d.length || 40) /* 0.19: any length from 10 s to 3 min */, shape: shapes.includes(a.shape) ? a.shape : d.shape || shapes[0],
      look: looks.includes(a.look) ? a.look : d.look || looks[0], narration: ['mac', 'file', 'none'].includes(a.narration) ? a.narration : 'none',
      /* 0.20: the language of the words on screen and in the narration */ language: ['en', 'hinglish', 'hi'].includes(a.language) ? a.language : 'en',
      voice: clean(a.voice, 60), /* 0.19.1: the generated voice is made on this computer or by ElevenLabs (the person's own key) */ voice_engine: a.voice_engine === 'elevenlabs' && /^[A-Za-z0-9]{1,64}$/.test(String(a.voice_id || '')) ? 'elevenlabs' : 'computer', voice_id: /^[A-Za-z0-9]{1,64}$/.test(String(a.voice_id || '')) ? String(a.voice_id) : '', voice_name: clean(a.voice_name, 100), voice_file: a.narration === 'file' ? String(a.voice_file || '') : '',
      /* 0.19: the person's own music under the film, and pictures of theirs to use in the frames */
      music_file: typeof a.music_file === 'string' ? a.music_file.slice(0, 1000) : '', pictures: (Array.isArray(a.pictures) ? a.pictures : []).filter(x => typeof x === 'string' && x.length < 1000).slice(0, 12), captions: a.captions !== false && a.captions !== 'false', brand: a.brand === true, reference: a.reference && typeof a.reference === 'object' && /^[\w-]{1,80}$/.test(a.reference.id || '') ? { id: a.reference.id, name: String(a.reference.name || '').slice(0, 120), url: /^visor:\/\//.test(a.reference.url || '') ? String(a.reference.url).slice(0, 500) : '' } : null, brand_look: typeof a.brand_look === 'string' && /^[a-z0-9-]{1,40}$/.test(a.brand_look) ? a.brand_look : '',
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
      /* 0.20: what a written scene shows in this beat */
      if (style.scene && clean(s.visual, 240)) out.visual = clean(s.visual, 240);
      if (HEX.test(s.paper || '')) out.paper = s.paper; if (HEX.test(s.accent || '')) out.accent = s.accent;
      if (s.shape === 'circle' || s.shape === 'half') out.shape = s.shape;
      if (Number.isFinite(+s.seconds) && +s.seconds >= 1.5 && +s.seconds <= 20) out.seconds = +s.seconds;
      /* 0.19 (pack 1.1): frame layouts and built-in pictures; anything the installed pack does not list is dropped */
      const layouts = style.layouts || [], icons = style.icons || [];
      if (layouts.includes(s.layout)) out.layout = s.layout;
      if (icons.includes(s.icon)) out.icon = s.icon;
      if (Array.isArray(s.items)) { const it = s.items.map(x => clean(x, 34)).filter(Boolean).slice(0, 4); if (it.length) out.items = it; }
      if (Array.isArray(s.icons)) { const it = s.icons.filter(x => icons.includes(x)).slice(0, 2); if (it.length) out.icons = it; }
      if (Array.isArray(s.values)) { const v = s.values.map(Number).filter(x => Number.isFinite(x) && x > 0 && x < 1e12).slice(0, 6); if (v.length >= 2) out.values = v; }
      if (clean(s.stat, 10)) out.stat = clean(s.stat, 10);
      if (typeof s.flip === 'boolean') out.flip = s.flip;
      if (out.layout === 'stat' && !out.stat) delete out.layout;
      if ((out.layout === 'list' || out.layout === 'versus') && (out.items || []).length < 2) delete out.layout;
      return out;
    });
    return { title: clean(plan.title, 80) || job.name, look: looks.includes(plan.look) ? plan.look : job.answers.look, shots };
  }

  // The plan without any AI: each sentence (or two short ones) is a shot; its key word is the longest
  // word that is not a small joining word.
  /* 0.19: a script alone still gets pictures: each line is matched to a built-in paper-cut picture and a layout */
  const ICON_WORDS = [['plane', /\b(travel\w*|trip|flight|fly|flying|airline|airport|tour\w*|vacation|holiday)/i], ['bed', /\b(hotel|stay|sleep|resort|room)/i], ['ticket', /\b(ticket\w*|booking|pass|event|movie|show)/i],
    ['chart', /\b(stock\w*|market|nifty|sensex|index|growth|grow\w*|return\w*|profit|rise|rose|trend|perform\w*|compar\w*)/i], ['coins', /\b(invest\w*|money|rupee\w*|saving\w*|cash|fund\w*|wealth|sip|earn\w*|income|price|cost|pay\w*)/i],
    ['folder', /\b(portfolio|basket|collection|file\w*|document\w*|plan)/i], ['magnifier', /\b(research\w*|search\w*|find|found|look\w*|study|studied|analy\w*|discover\w*|check\w*)/i],
    ['people', /\b(people|everyone|friends?|team|users?|customers?|investors?|community|crowd|family|audience|they)\b/i], ['bulb', /\b(idea\w*|thought|think|insight|realis\w*|realiz\w*|learn\w*|trick|tip)/i],
    ['rocket', /\b(start\w*|launch\w*|join|begin|fast|boost|scale|build\w*)/i], ['phone', /\b(app|phone|mobile|online|platform\w*|website|download|screen)/i], ['bank', /\b(bank\w*|loan|credit|tax|government|rbi|sebi)/i],
    ['clock', /\b(time|years?|months?|days?|hours?|minutes?|today|daily|wait|long|history)/i], ['globe', /\b(world|global|country|countries|india|earth|international)/i], ['house', /\b(home|house|rent|property|real estate)/i],
    ['cart', /\b(buy|bought|shop\w*|sell|sold|order\w*|store)/i], ['car', /\b(car|drive|driving|road|vehicle|auto)/i], ['book', /\b(book|read\w*|story|course|lesson|guide)/i], ['cap', /\b(school|college|student\w*|degree|exam|teach\w*)/i],
    ['shield', /\b(safe\w*|secur\w*|protect\w*|risk\w*|insur\w*|trust)/i], ['trophy', /\b(win\w*|won|best|top|success\w*|champion|goal)/i], ['target', /\b(target|aim|focus|goal|exact\w*)/i], ['heart', /\b(love\w*|like\w*|health\w*|care|favou?rite)/i],
    ['camera', /\b(photo\w*|camera|video\w*|film|shoot|picture)/i], ['mic', /\b(podcast|voice|speak\w*|talk\w*|say|said|sing)/i], ['chat', /\b(chat|message\w*|ask\w*|question\w*|answer\w*|comment\w*|tell)/i], ['mail', /\b(email|mail|letter|send|sent|inbox)/i],
    ['sun', /\b(sun\w*|summer|light|bright|morning|day)/i], ['cloud', /\b(cloud\w*|sky|rain|weather|air)/i], ['leaf', /\b(plant\w*|tree|green|nature|organic|food|farm\w*)/i], ['gear', /\b(work\w*|system|machine|engine|process|tool\w*|setting\w*|how)/i],
    ['key', /\b(key|secret|unlock|access|solution)/i], ['calendar', /\b(calendar|date|schedule|week|monday|deadline)/i], ['wallet', /\b(wallet|spend\w*|budget|expense\w*|salary)/i], ['eye', /\b(see|saw|watch\w*|view\w*|notice\w*|visible)/i], ['hand', /\b(good|great|yes|agree|recommend|easy|simple)/i]];
  function pictureFor(line, used) { for (const [name, re] of ICON_WORDS) if (re.test(line) && !used.has(name)) return name; for (const [name, re] of ICON_WORDS) if (re.test(line)) return name; return null; }
  function dress(shots, style) {
    const layouts = style.layouts || [], icons = new Set(style.icons || []); if (!layouts.length) return shots;
    const used = new Set(), spare = ['star', 'bulb', 'arrow', 'check', 'flag', 'target'].filter(x => icons.has(x)); let prev = '';
    return shots.map((s, i) => {
      const out = { ...s }, line = s.line;
      if (!(s.images || []).length) { const name = pictureFor(line, used); out.icon = name && icons.has(name) ? name : spare[i % Math.max(1, spare.length)]; if (out.icon) used.add(out.icon); }
      /* a number worth a card has a unit or a currency sign ("1 Cr", "72%", "$40"), or is at least three digits */
      const num = /(?:\u20b9|rs\.?\s?|\$)\d[\d,.]*\d?\s?(?:cr\b|crore\b|lakh\b|k\b|million\b|billion\b)?\+?|\d[\d,.]*\s?(?:%|x\b|cr\b|crore\b|lakh\b|k\b|million\b|billion\b)\+?|\b\d{3,}(?:,\d{3})*\+?/i.exec(line), numText = num && num[0].trim().replace(/\s+/g, ' ').replace(/[.,]$/, '');
      const listM = /[:\u2014-]\s*([^.!?]+,[^.!?]+)[.!?]?\s*$/.exec(line) || /\b((?:[\w'-]+(?: [\w'-]+)?, ){2,}(?:and |or )?[\w'-]+(?: [\w'-]+)?)[.!?]?\s*$/.exec(line);
      const items = listM ? listM[1].split(/,\s*(?:and |or )?|\s+and\s+/).map(x => x.trim().replace(/[.!?]$/, '')).filter(x => x && x.length <= 34) : [];
      const vs = /\b(.{2,22}?)\s+(?:vs\.?|versus)\s+(.{2,22}?)(?:[.,!?]|$)/i.exec(line);
      let layout = 'collage';
      if (vs && layouts.includes('versus')) { layout = 'versus'; out.items = [vs[1].trim().split(' ').slice(-3).join(' '), vs[2].trim().split(' ').slice(0, 3).join(' ')]; }
      else if (items.length >= 3 && layouts.includes('list')) { layout = 'list'; out.items = items.slice(0, 4); }
      else if (/\b(against|compared to|compared with|grew|growth|returns?|rose|doubled|performance|would(?:.ve| have) done)\b/i.test(line) && layouts.includes('chart')) layout = 'chart';
      else if (numText && /\d/.test(numText) && numText.length >= 2 && numText.length <= 10 && !/^(19|20)\d\d$/.test(numText) && layouts.includes('stat')) { layout = 'stat'; out.stat = numText; if (!out.headline) out.headline = line.replace(num[0], '\u0001').replace(/\u0001\s+(of|in|for|per)\b/i, '').replace('\u0001', '').replace(/\s+/g, ' ').trim().split(' ').slice(0, 5).join(' ').replace(/[.,!?]$/, '').slice(0, 40); }
      else if ((i === shots.length - 1 && shots.length > 2) && layouts.includes('title')) layout = 'title';
      if (layout === prev && layout === 'collage') out.flip = i % 2 === 0; // two picture frames in a row: mirror the second
      out.layout = layout; prev = layout; return out;
    });
  }
  function localPlan(job, style) {
    const sentences = job.answers.script.replace(/\n+/g, ' ').match(/[^.!?]+[.!?]*/g)?.map(s => s.trim()).filter(Boolean) || [];
    const shots = []; let cur = '';
    for (const s of sentences) { cur = cur ? cur + ' ' + s : s; if (cur.split(/\s+/).length >= 7) { shots.push(cur); cur = ''; } }
    if (cur) { if (shots.length && cur.split(/\s+/).length < 4) shots[shots.length - 1] += ' ' + cur; else shots.push(cur); }
    while (shots.length < 2 && shots.length) { const w = shots[0].split(/\s+/); if (w.length < 4) break; const h = Math.ceil(w.length / 2); shots.splice(0, 1, w.slice(0, h).join(' '), w.slice(h).join(' ')); }
    const papers = style.palette?.papers || [], accents = style.palette?.accents || [];
    const per = job.answers.length / Math.max(1, shots.length), own = Object.keys(job.images || {});
    return checkPlan({ title: job.name, look: job.answers.look, shots: dress(shots.map((line, i) => {
      const words = line.split(/\s+/).map(w => w.replace(/[^\p{L}\p{N}'-]/gu, '')).filter(Boolean);
      const key = words.filter(w => !STOP.has(w.toLowerCase())).sort((a, b) => b.length - a.length || words.indexOf(a) - words.indexOf(b))[0] || words[0] || 'NOTE';
      return { line, word: key.toUpperCase().slice(0, 14), paper: papers[i % papers.length], accent: accents[i % accents.length], seconds: Math.max(2, Math.min(8, per)),
        /* the person's pictures, one per shot in the order given */ ...(own[i] ? { images: [{ image_id: own[i], role: 'hero' }] } : {}) };
    }), style) }, job, style);
  }

  // Shot times. With a voice: the transcript words are matched to the shot lines in order; a shot starts
  // when its first word is spoken and its word lands when it is said. Without: each shot gets its seconds.
  /* 0.19: timing when each line was spoken on its own (host.makeVoice): every frame is exactly its line's piece */
  function timeSegments(job, segments) {
    const out = {};
    job.plan.shots.forEach(s => {
      const g = segments.find(x => x.id === s.id); if (!g) return;
      const ws = g.words.map(w => ({ ...w })), own = s.line.split(/\s+/).filter(Boolean);
      if (own.length === ws.length) ws.forEach((w, k) => { w.text = own[k]; });
      const key = norm(String(s.word || '').split(/\s+/)[0]), hit = ws.find(w => norm(w.text) === key || (key && norm(w.text).startsWith(key.slice(0, 5))));
      out[s.id] = { start: g.start, end: g.end, words: ws, wordAt: +(hit ? hit.start : (ws[Math.floor(ws.length * 0.4)]?.start ?? g.start + Math.min(0.8, (g.end - g.start) * 0.4))).toFixed(3) };
    });
    return out;
  }
  /* 0.19: every frame starts and ends on a whole video frame, so a frame drawn once keeps its exact length when it is reused */
  function frameTimes(timing, job, fps = 30) {
    const ids = job.plan.shots.map(s => s.id), q = t => Math.round(t * fps) / fps;
    ids.forEach((id, i) => { const t = timing[id]; if (!t) return; t.start = i ? q(t.start) : 0; });
    ids.forEach((id, i) => { const t = timing[id]; if (!t) return; t.end = i < ids.length - 1 ? timing[ids[i + 1]].start : q(t.end); if (t.end - t.start < 1 / fps) t.end = t.start + 1 / fps; });
    return timing;
  }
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
  return { root, folder, read, write, list, summary, create, checkPlan, localPlan, dress, timeShots, timeSegments, frameTimes, addNote, answersFrom, STATES };
}
module.exports = { createJobs, norm };
