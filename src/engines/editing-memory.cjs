'use strict';
/* 0.19: the editing memory. One file on this computer that every AI route reads before it edits and writes to after:
   the rule book (how to read the vibe of the footage, a recipe per vibe, the order of work, hard rules), what this
   person likes, lessons from their reactions, the comments they left in Review with AI, and a log of every AI edit.
   A lesson that is confirmed twice, or that the person states as a standing wish, becomes a rule. Nothing here leaves
   the computer. A readable copy (Markdown) is written next to it after every change. */
const fs = require('fs'), path = require('path'), { randomUUID } = require('crypto');

const clip = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, n);
const today = () => new Date().toISOString().slice(0, 10);
const uid = p => p + randomUUID().slice(0, 8);
const plainError = m => Object.assign(Error(m), { plain: true });

// ---------------------------------------------------------------- the starting rule book
const VIBES = [
  { id: 'hype', name: 'Hype / sport', signals: 'fast motion, effort, impacts, a clear best moment', recipe: {
    structure: 'Hook (0 to 2 s: place and promise), build to the first strong hit of the music, drop on the single best action (slowed), roll call or montage on the beat, cool-down, end card.',
    pacing: 'Cuts on beats. 2 beats per shot when a person needs to be recognised, 1 beat for pure action, never under 0.6 s for a shot the viewer has not seen before.',
    slow_motion: 'Only the best moment: 0.25x for at most 2.5 s on 30 fps footage, with the contact frame on a beat.',
    colour: 'Natural. Contrast +5 at most. No look preset unless the person asks.',
    text: 'Heavy condensed capitals (Anton, Bebas Neue, Oswald 700), white with one accent colour, 1 to 3 words, entrance by slam or mask-up. A small mono tag above for context.',
    sound: 'Riser into the drop, impact on the drop, a swish and a thud on the hit, short whooshes on whip cuts, soft clicks when a label appears. Clip sound at about 30 percent.',
    effects: 'Punch-in and a short shake on the impact only. No constant shake, no strobe.' } },
  { id: 'comedy', name: 'Comedy / friends', signals: 'mistakes, poses, reactions, people looking at the camera', recipe: {
    structure: 'Set-up line, the moment, hold one beat longer than feels needed, label.',
    pacing: 'Slower than hype: 2 to 3 beats per joke. Let the action finish inside the shot.',
    colour: 'Natural.',
    text: 'Deadpan captions that name what is happening in a serious voice. Label first as a small tag, punchline as the headline. Never explain the joke twice.',
    sound: 'One comic sound per joke, on the reveal, not on the cut. Lower the music a little under a punchline.',
    effects: 'Slow zoom-in on the face or the mistake. One freeze on the funniest frame per video at most.',
    care: 'Jokes are about situations, not about a person\'s body or ability. When unsure, pick a different moment.' } },
  { id: 'cinematic', name: 'Cinematic / mood', signals: 'slow moves, landscapes, light, few faces', recipe: {
    structure: 'Wide, medium, detail, repeated. End on the widest or the most personal shot.',
    pacing: '3 to 5 s shots, dissolves allowed, cuts on phrases of the music rather than every beat.',
    colour: 'The one vibe where a look helps. Strength 30 to 50, check skin first. Letterbox bars only if the person wants the film feel.',
    text: 'Small, wide-spaced, serif or light sans, lower third or centre, fade in.',
    sound: 'Ambience under music, almost no hit sounds.' } },
  { id: 'premium', name: 'Premium / brand', signals: 'a product or person presented cleanly, controlled light', recipe: {
    structure: 'One idea per shot, the product or person always sharp and centred.',
    pacing: 'Even. Speed changes are smooth, never jumpy.',
    colour: 'Clean and neutral, matched across shots. No grain.',
    text: 'One family, two weights, generous margins, the brand\'s colours only.',
    sound: 'Restrained. Soft whooshes and clicks, no meme sounds.' } },
  { id: 'talking-head', name: 'Talking head / explainer', signals: 'one person speaking to camera, the words carry it', recipe: {
    structure: 'Hook sentence in the first 2 s, then the points, then one call to action.',
    pacing: 'Remove pauses, cut on words, punch in on key lines.',
    text: 'Captions always on, 2 to 4 words per line, key word highlighted.',
    sound: 'Music at 10 to 20 percent and lowered under speech.' } },
  { id: 'vlog', name: 'Vlog / day in the life', signals: 'many short moments in time order', recipe: {
    structure: 'Time order. Open on the most interesting moment, then go back to the start of the day.',
    pacing: '1.5 to 3 s per moment, a breath every 4 or 5 shots.',
    colour: 'Natural, matched across shots.',
    text: 'Short place and time labels, one style.',
    sound: 'Keep the sound of the place under light music.' } },
  { id: 'satire', name: 'Satire / deadpan', signals: 'a serious frame around an unserious subject (for example a news treatment)', recipe: {
    structure: 'Broadcast frame: ident, headline strap, reporter line, ticker, sign-off.',
    pacing: 'Slow and formal on purpose. The humour is the gap between tone and subject.',
    colour: 'Slightly flat. An old-TV feel only if asked.',
    text: 'Formal headline type, lower-third straps, a clock or bug in the corner.',
    sound: 'A news sting at the top, no meme sounds.' } }
];
const SIGNALS = [
  'What the person asked for (their words: hype, funny, premium, cinematic, clean). This overrides everything else.',
  'Who it is for: their account and past videos set the tone and the language of the text.',
  'Subject: contact sheets of the source (sport, talking head, travel, food, product, event).',
  'Motion: footage_report shake and shot changes. Fast action supports fast cuts; static shots need text or zoom.',
  'People: one hero or a group. A group edit shows everyone at least once.',
  'Faces and emotion: laughing, posing and mistakes are comedy material; focus and effort are hype material.',
  'Speech: get_transcript. If people talk and it matters, build the edit on the words, not on the music.',
  'Colour of the location: strong coloured light or surfaces mean grade lightly.',
  'Frame rate: without 60 or 120 fps, slow motion must be short (under about 2.5 s).'
];
const ORDER = [
  'Read the editing memory (lessons beat defaults) and the person\'s request again.',
  'Look at every source file (contact sheets). List the people, the best moments and the funny moments.',
  'Name the vibe (one main, at most one secondary) and record it with log_edit before the first change. If the edit is large or the brief is open, show a one-paragraph plan with a shot list first.',
  'Choose music from the person\'s own sound library first (search_sounds, built_in false), built-in second. Pick by length, where its main hit falls and tempo. Say that it was chosen without hearing it.',
  'Place the music, find beats, and put the main hit of the music on the best moment of the footage.',
  'Build the timeline on the beat grid. Then speed changes. Then check the cut times again.',
  'Reframe each shot so the subject is inside the frame and clear of text.',
  'Colour last and lightly.',
  'Text, then sound effects (the person\'s pack first), then effects.',
  'check_project for the target platform, then a contact sheet of every cut and every title, then render.',
  'Tell the person what was done, what could not be checked (sound) and what to look at. Update log_edit with the recipe used.'
];
const HARD = [
  'Everyone appears. In a group edit, list the people and tick each one off against the shot list.',
  'Natural colour by default. No look preset, grain, vignette or bars unless asked or the vibe is Cinematic; then low strength, and look at a skin-tone frame before and after.',
  'The person\'s assets first: their sound pack, fonts, text kits and brand colours before anything built in.',
  'Text stays in the safe area. For Reels: centre no lower than 74 percent of the height, right edge left of 88 percent, nothing in the top 10 percent.',
  'Text never covers a face or the action it describes.',
  'One accent colour per video.',
  'No more than 3 text styles (headline, tag, small caption).',
  'Every sound effect has a visible reason (a cut, a hit, a label, a joke).',
  'Verify with frames, not with the tool\'s answer.',
  'Do not claim a sync or a mix sounds right. Say it was placed by numbers.',
  'Keep versions. Save a snapshot before any large change; never overwrite the version the person last saw.'
];
const CHECKS = [
  'Length is inside what was asked.',
  'The first 0.5 s has motion and a reason to stay.',
  'Contact sheet at every cut: no black frames, no sideways clips, subject in frame.',
  'Contact sheet at every title: readable, not cut off, not on a face.',
  'Music runs to the end and fades; nothing is silent by accident.',
  'check_project with the platform shows no warnings.'
];
const HOW = 'Lessons and preferences come from this person and beat every default below. Before the first edit: read this, read the vibe of the footage (read_vibe), choose one main vibe and record it with log_edit. After the person reacts: turn each reaction into add_lesson with the exact setting that caused it. Each comment under feedback_to_learn_from needs either add_lesson (pass its id in feedback_ids) or update_editing_memory action "dismiss_feedback" when it only concerns that one video.';

const fresh = () => ({
  version: 1, created: Date.now(),
  vibes: JSON.parse(JSON.stringify(VIBES)),
  rules: HARD.map((text, i) => ({ id: 'r-seed-' + (i + 1), text, scope: 'always', source: 'rule book', status: 'active', created: today() })),
  preferences: [], lessons: [], log: [], feedback: []
});

// two rules say the same thing when most of their meaningful words match
const words = s => new Set(String(s).toLowerCase().replace(/[^a-z0-9ऀ-ॿ ]+/g, ' ').split(/\s+/).filter(w => w.length > 3));
function alike(a, b) { const A = words(a), B = words(b); if (A.size < 3 || B.size < 3) return String(a).trim().toLowerCase() === String(b).trim().toLowerCase(); let n = 0; for (const w of A) if (B.has(w)) n++; return n / Math.min(A.size, B.size) >= 0.7; }

function createMemory({ dir, log = () => { } }) {
  const file = path.join(dir, 'editing-memory.json'), mdFile = path.join(dir, 'Editing rule book.md');
  let data = null, lastRead = 0, lastNudge = 0;
  function load() {
    if (data) return data;
    try { const d = JSON.parse(fs.readFileSync(file, 'utf8')); if (d && typeof d === 'object' && Array.isArray(d.rules)) data = { ...fresh(), ...d }; } catch (e) { if (e.code !== 'ENOENT') { try { fs.copyFileSync(file, file + '.unreadable-' + Date.now()); } catch { } log('editing memory unreadable, started fresh: ' + e.message); } }
    if (!data) data = fresh();
    for (const k of ['vibes', 'rules', 'preferences', 'lessons', 'log', 'feedback']) if (!Array.isArray(data[k])) data[k] = fresh()[k];
    return data;
  }
  function save() {
    fs.mkdirSync(dir, { recursive: true });
    const tmp = file + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(data, null, 1), { mode: 0o600 }); fs.renameSync(tmp, file);
    try { fs.writeFileSync(mdFile, markdown(), { mode: 0o600 }); } catch (e) { log('rule book copy not written: ' + e.message); }
  }
  const vibeId = v => { const s = clip(v, 40).toLowerCase(); if (!s) return ''; const hit = load().vibes.find(x => x.id === s || x.name.toLowerCase() === s || x.name.toLowerCase().split(' / ').includes(s) || x.id.replace('-', ' ') === s); if (!hit) throw plainError(`There is no vibe "${v}". Use one of: ${load().vibes.map(x => x.id).join(', ')}.`); return hit.id; };
  const scopeOf = v => { const s = clip(v, 40).toLowerCase(); return !s || s === 'always' || s === 'all' ? 'always' : vibeId(s); };

  // ---------------------------------------------------------------- reading
  function read({ vibe, project_id } = {}) {
    const d = load(), want = vibe ? vibeId(vibe) : ''; lastRead = Date.now();
    const active = x => x.status !== 'retired';
    const out = {
      how_to_use: HOW,
      preferences: d.preferences.map(p => ({ id: p.id, text: p.text })),
      rules: d.rules.filter(active).filter(r => r.scope === 'always' || !want || r.scope === want).map(r => ({ id: r.id, rule: r.text, ...(r.scope !== 'always' ? { for_vibe: r.scope } : {}), from: r.source })),
      lessons: d.lessons.filter(active).slice(-30).reverse().map(l => ({ id: l.id, date: l.date, ...(l.project ? { project: l.project } : {}), what_happened: l.what, rule: l.rule, ...(l.cause ? { cause: l.cause } : {}), ...(l.scope !== 'always' ? { for_vibe: l.scope } : {}), status: l.status === 'promoted' ? 'now a rule' : l.count > 1 ? 'confirmed ' + l.count + ' times' : 'new' })),
      feedback_to_learn_from: d.feedback.filter(f => f.status === 'new').slice(-30).map(f => ({ feedback_id: f.id, ...(f.project ? { project: f.project } : {}), date: f.date, comment: f.text })),
      vibe_signals: SIGNALS,
      vibes: d.vibes.map(v => ({ id: v.id, name: v.name, typical_signals: v.signals, ...(!want || want === v.id ? { recipe: v.recipe } : {}) })),
      order_of_work: ORDER, checks_before_done: CHECKS,
      recent_edits: d.log.slice(-8).reverse().map(e => ({ date: e.date, project: e.project, vibe: e.vibe + (e.secondary ? ' + ' + e.secondary : ''), ...(e.music ? { music: e.music } : {}), ...(e.length ? { length_s: e.length } : {}), ...(e.recipe ? { recipe: e.recipe } : {}), reaction: e.reaction || 'not recorded yet' }))
    };
    if (project_id) { const mine = d.log.filter(e => e.project_id === project_id).slice(-1)[0]; if (mine) out.this_project = { vibe: mine.vibe, ...(mine.secondary ? { secondary_vibe: mine.secondary } : {}), ...(mine.why ? { why: mine.why } : {}), ...(mine.recipe ? { recipe: mine.recipe } : {}), reaction: mine.reaction || 'not recorded yet' }; }
    if (!out.feedback_to_learn_from.length) delete out.feedback_to_learn_from;
    return out;
  }
  // a short version for the app's own AI routes (Re-edit with a key, Chat), which have no tools for the memory
  function digest(max = 2400) {
    const d = load(), lines = [];
    if (d.preferences.length) lines.push('What this person likes:', ...d.preferences.map(p => '- ' + p.text));
    const rules = d.rules.filter(r => r.status !== 'retired'); if (rules.length) lines.push('Rules:', ...rules.map(r => '- ' + r.text + (r.scope !== 'always' ? ' (' + r.scope + ')' : '')));
    const ls = d.lessons.filter(l => l.status === 'new' || l.status === 'confirmed').slice(-12).reverse(); if (ls.length) lines.push('Lessons from earlier videos:', ...ls.map(l => '- ' + l.rule));
    const text = lines.join('\n'); return text.length > max ? text.slice(0, max) + '\n...' : text;
  }

  // ---------------------------------------------------------------- writing
  function promote(l) {
    const d = load(); l.status = 'promoted';
    if (!d.rules.some(r => r.status === 'active' && alike(r.text, l.rule))) d.rules.push({ id: uid('r-'), text: l.rule, scope: l.scope || 'always', source: 'lesson ' + l.id + (l.project ? ' (' + l.project + ')' : ''), status: 'active', created: today() });
  }
  function addLesson(a = {}) {
    const d = load(), rule = clip(a.rule, 400), what = clip(a.what_happened, 600);
    if (!rule) throw plainError('Give rule: what to do or not do next time, in one sentence.');
    const scope = scopeOf(a.scope), ids = Array.isArray(a.feedback_ids) ? a.feedback_ids.map(x => clip(x, 40)) : [];
    let l = a.confirms ? d.lessons.find(x => x.id === a.confirms) : d.lessons.find(x => x.status !== 'retired' && x.scope === scope && alike(x.rule, rule));
    if (a.confirms && !l) throw plainError(`There is no lesson "${a.confirms}". get_editing_memory lists them.`);
    let state;
    if (l) { l.count = (l.count || 1) + 1; (l.confirmed = l.confirmed || []).push(today()); if (what && !l.what.includes(what)) l.what = clip(l.what + ' Again: ' + what, 900); if (l.status !== 'promoted') l.status = 'confirmed'; state = 'confirmed'; }
    else { l = { id: uid('l-'), date: today(), project_id: clip(a.project_id, 80), project: clip(a.project, 80), what, rule, cause: clip(a.cause, 300), scope, status: 'new', count: 1 }; d.lessons.push(l); state = 'saved'; }
    if (l.status !== 'promoted' && (a.standing === true || l.count >= 2)) { promote(l); state = 'saved and made a rule'; }
    for (const f of d.feedback) if (ids.includes(f.id)) { f.status = 'learned'; f.lesson = l.id; }
    if (d.lessons.length > 200) d.lessons = d.lessons.filter(x => x.status !== 'retired').slice(-200);
    save();
    return { lesson_id: l.id, result: state, times_seen: l.count, note: l.status === 'promoted' ? 'It is now a rule and is returned with every get_editing_memory.' : 'It becomes a rule when it is confirmed once more, or now if you pass standing true because the person stated it as a standing wish.' };
  }
  function logEdit(a = {}) {
    const d = load(), pid = clip(a.project_id, 80); if (!pid) throw plainError('Give project_id.');
    let e = d.log.filter(x => x.project_id === pid).slice(-1)[0]; const isNew = !e || a.new_version === true;
    if (isNew) { if (!a.vibe) throw plainError('Give vibe for the first log_edit of a project. get_editing_memory lists the vibes.'); e = { id: uid('e-'), date: today(), project_id: pid }; d.log.push(e); }
    if (a.project) e.project = clip(a.project, 80);
    if (a.vibe) e.vibe = vibeId(a.vibe);
    if (a.secondary_vibe !== undefined) e.secondary = a.secondary_vibe ? vibeId(a.secondary_vibe) : '';
    for (const [k, n, to] of [['why', 500], ['music', 160], ['recipe', 900, 'recipe'], ['reaction', 600], ['asked_for', 300]]) if (a[k] !== undefined) e[to || k] = clip(a[k], n);
    if (a.length_seconds != null) e.length = Math.round(+a.length_seconds * 10) / 10 || undefined;
    if (a.numbers && typeof a.numbers === 'object') e.numbers = Object.fromEntries(Object.entries(a.numbers).slice(0, 8).map(([k, v]) => [clip(k, 30), typeof v === 'number' ? v : clip(v, 40)]));
    e.updated = today(); if (d.log.length > 400) d.log = d.log.slice(-400);
    save();
    return { logged: true, entry: isNew ? 'new' : 'updated', vibe: e.vibe, ...(a.reaction ? { note: 'If the reaction says something that should hold for later videos too, save it with add_lesson.' } : {}) };
  }
  function update(a = {}) {
    const d = load(), act = a.action, id = clip(a.id, 40), text = clip(a.text, 400);
    const find = () => { const hit = [...d.rules, ...d.lessons, ...d.preferences, ...d.feedback].find(x => x.id === id); if (!hit) throw plainError(`There is nothing with id "${id}" in the editing memory.`); return hit; };
    if (act === 'add_preference') { if (!text) throw plainError('Give text.'); const same = d.preferences.find(p => alike(p.text, text)); if (same) same.text = text; else d.preferences.push({ id: uid('p-'), text, created: today() }); }
    else if (act === 'add_rule') { if (!text) throw plainError('Give text.'); if (!d.rules.some(r => r.status === 'active' && alike(r.text, text))) d.rules.push({ id: uid('r-'), text, scope: scopeOf(a.scope), source: a.by === 'person' ? 'the person' : 'assistant', status: 'active', created: today() }); }
    else if (act === 'retire') { const x = find(); if (d.preferences.includes(x)) d.preferences = d.preferences.filter(p => p !== x); else if (d.feedback.includes(x)) x.status = 'dismissed'; else { x.status = 'retired'; x.retired = today(); if (text) x.why_retired = text; } }
    else if (act === 'restore') { const x = find(); if (x.status === 'retired') { x.status = d.lessons.includes(x) ? (x.count > 1 ? 'confirmed' : 'new') : 'active'; delete x.retired; } }
    else if (act === 'edit') { const x = find(); if (!text) throw plainError('Give text.'); if (d.lessons.includes(x)) x.rule = text; else x.text = text; if (a.scope && (d.rules.includes(x) || d.lessons.includes(x))) x.scope = scopeOf(a.scope); }
    else if (act === 'promote') { const x = d.lessons.find(l => l.id === id); if (!x) throw plainError(`There is no lesson "${id}".`); promote(x); }
    else if (act === 'dismiss_feedback') { const ids = (Array.isArray(a.feedback_ids) ? a.feedback_ids : [id]).map(x => clip(x, 40)); let n = 0; for (const f of d.feedback) if (ids.includes(f.id) && f.status === 'new') { f.status = 'dismissed'; n++; } if (!n) throw plainError('None of those feedback ids is waiting.'); }
    else if (act === 'edit_recipe') { const v = d.vibes.find(x => x.id === vibeId(a.vibe)); const part = clip(a.part, 30).toLowerCase().replace(/ /g, '_'); if (!part || !text) throw plainError('Give part (for example pacing, colour, text, sound) and text.'); v.recipe[part] = text; v.changed = today(); }
    else throw plainError('action must be one of: add_preference, add_rule, edit, retire, restore, promote, dismiss_feedback, edit_recipe.');
    save(); return { saved: true };
  }
  // a comment the person wrote in Review with AI: kept until an assistant turns it into a lesson or sets it aside
  function noteFeedback(a = {}) {
    const d = load(), cid = clip(a.comment_id, 40), text = clip(a.text, 1000); if (!cid) return { ok: false };
    const key = clip(a.project_id, 80) + ':' + cid, old = d.feedback.find(f => f.key === key);
    if (a.removed) { if (old && old.status === 'new') { d.feedback = d.feedback.filter(f => f !== old); save(); } return { ok: true }; }
    if (!text) return { ok: false };
    if (old) { if (old.text === text) return { ok: true }; old.text = text; if (old.status === 'dismissed') old.status = 'new'; }
    else d.feedback.push({ id: uid('f-'), key, project_id: clip(a.project_id, 80), project: clip(a.project, 80), text, at: +a.at || 0, date: today(), status: 'new' });
    if (d.feedback.length > 300) d.feedback = d.feedback.slice(-300);
    save(); return { ok: true };
  }

  // ---------------------------------------------------------------- reading the vibe of a project
  async function readVibe(a, editor, tool) {
    const d = load(), pid = clip(a.project_id, 80), signals = {}, reasons = [], score = Object.fromEntries(d.vibes.map(v => [v.id, 0]));
    const add = (v, n, why) => { score[v] += n; reasons.push(why + ' (' + v + ')'); };
    let files = [];
    try { const p = await editor('get_project', { project_id: pid, detail: 'brief' }); signals.project = { name: p.name, shape: p.shape || p.canvas, length_s: p.duration, clips: Array.isArray(p.clips) ? p.clips.length : p.clip_count }; } catch (e) { throw e; }
    try { files = (await editor('footage_report', { project_id: pid })).files || []; } catch (e) { signals.footage_problem = String(e.message || e).slice(0, 160); }
    const vids = files.filter(f => f.kind === 'video' && !f.problem);
    if (vids.length) {
      const total = vids.reduce((s, f) => s + (f.duration || 0), 0) || 1, w = k => vids.reduce((s, f) => s + (f[k] == null ? 0 : f[k] * (f.duration || 0)), 0) / total;
      const shake = vids.filter(f => f.shake).length ? Math.round(vids.reduce((s, f) => s + (f.shake?.score || 0) * (f.duration || 0), 0) / total) : null;
      const silent = Math.round(w('silent_percent')), cutsPerMin = Math.round(vids.reduce((s, f) => s + (f.shot_changes || 0), 0) / (total / 60) * 10) / 10, fps = Math.max(...vids.map(f => f.fps || 0)), longest = Math.max(...vids.map(f => f.duration || 0));
      signals.footage = { video_files: vids.length, total_s: Math.round(total), longest_file_s: Math.round(longest), average_file_s: Math.round(total / vids.length * 10) / 10, camera_shake_0_to_100: shake, silent_percent: silent, shot_changes_per_minute: cutsPerMin, highest_fps: fps || null, slow_motion: fps >= 50 ? 'footage allows long slow motion' : 'keep slow motion under about 2.5 s' };
      if (vids.length >= 6 && total / vids.length < 25) { add('hype', 1, 'many short files'); add('vlog', 1, 'many short files'); }
      if (shake != null && shake >= 35) add('hype', 2, 'the camera moves a lot');
      if (shake != null && shake < 12 && vids.length <= 3) { add('talking-head', 1, 'steady camera, few files'); add('premium', 1, 'steady camera, few files'); }
      if (shake != null && shake < 20 && vids.length > 3 && total / vids.length > 8) add('cinematic', 1, 'steady, longer shots');
      if (longest > 90 && silent < 35) add('talking-head', 2, 'a long file with sound most of the time');
    }
    // 0.20: what happens in the footage (laughter, cheering, hits, faces), from find_moments on the longest files
    if (tool && vids.length) {
      const seen = { laughter: 0, cheering: 0, impact: 0, faces_appear: 0, looking_at_camera: 0 }; let checked = 0;
      for (const f of vids.slice().sort((x, y) => (y.duration || 0) - (x.duration || 0)).slice(0, 4)) {
        try { const r = await tool('find_moments', { project_id: pid, asset_id: f.asset_id, kinds: Object.keys(seen), max_per_kind: 10 }); const m = (r && (r.data || r)).moments || []; checked++; for (const x of m) if (x.kind in seen && (x.score ?? 100) >= 40) seen[x.kind]++; } catch { }
      }
      if (checked) {
        signals.moments = { files_checked: checked, ...seen };
        if (seen.laughter >= 1) add('comedy', 2 + Math.min(2, seen.laughter - 1), 'laughter in the footage');
        if (seen.cheering >= 1) add('hype', 1, 'cheering in the footage');
        if (seen.impact >= 3) add('hype', 2, 'many hits or impacts');
        if (seen.looking_at_camera + seen.faces_appear >= 4 && signals.footage?.camera_shake_0_to_100 < 25) add('talking-head', 1, 'faces to camera');
        if (seen.looking_at_camera >= 3) add('comedy', 1, 'people looking at the camera');
      }
    }
    try { const t = await editor('get_transcript', { project_id: pid }); const n = (t.lines || []).reduce((s, l) => s + String(l.text || '').split(/\s+/).filter(Boolean).length, 0), dur = t.duration || signals.project?.length_s || 0; signals.speech = (t.lines || []).length ? { words: n, words_per_second: dur ? Math.round(n / dur * 10) / 10 : null } : 'no transcript yet (get_transcript with generate true shows whether people talk)'; if (dur && n / dur > 1.2) add('talking-head', 3, 'people talk most of the time'); else if (dur && n && n / dur < 0.4) add('hype', 1, 'little speech'); } catch { }
    const past = d.log.slice(-6).reverse().map(e => ({ project: e.project, vibe: e.vibe + (e.secondary ? ' + ' + e.secondary : ''), reaction: e.reaction || 'not recorded yet' }));
    const ranked = Object.entries(score).sort((x, y) => y[1] - x[1]), top = ranked[0], second = ranked[1];
    const mine = d.log.filter(e => e.project_id === pid).slice(-1)[0];
    return {
      signals, ...(mine ? { already_chosen_for_this_project: { vibe: mine.vibe, ...(mine.secondary ? { secondary_vibe: mine.secondary } : {}), ...(mine.reaction ? { reaction: mine.reaction } : {}) } } : {}),
      suggestion: top[1] > 0 ? { vibe: top[0], ...(second[1] > 0 && second[0] !== top[0] ? { secondary_vibe: second[0] } : {}), confidence: top[1] >= 3 && top[1] - second[1] >= 2 ? 'medium' : 'low', because: reasons } : { vibe: null, because: ['The numbers do not point anywhere. Decide from the contact sheets and the person\'s words.'] },
      still_to_check: ['The person\'s own words about the feel they want: they override this suggestion.', 'A contact sheet of the source (get_frames): subject, people, faces and emotion, colour of the location.', ...(typeof signals.speech === 'string' ? ['Whether people talk (get_transcript with generate true).'] : [])],
      what_this_person_likes: d.preferences.map(p => p.text), their_recent_edits: past,
      vibes: d.vibes.map(v => ({ id: v.id, name: v.name, typical_signals: v.signals })),
      next: 'Choose one main vibe and at most one secondary, tell the person in one line, record it with log_edit (vibe, why), then take the recipe from get_editing_memory with that vibe.'
    };
  }

  // ---------------------------------------------------------------- the readable copy
  function markdown() {
    const d = load(), L = ['# Video Catter editing rule book', '', 'Kept by Video Catter on this computer. Every AI that edits here reads it first and adds to it afterwards. Change it in the app (Editing memory); this file is a copy and is rewritten after every change.', ''];
    const cell = s => String(s || '').replace(/\|/g, '/').replace(/\n/g, ' ');
    L.push('## What you like', '', ...(d.preferences.length ? d.preferences.map(p => '- ' + p.text) : ['Nothing saved yet.']), '');
    L.push('## Rules', '', ...d.rules.filter(r => r.status === 'active').map(r => '- ' + r.text + (r.scope !== 'always' ? ' (' + r.scope + ')' : '') + (r.source !== 'rule book' ? ' [from ' + r.source + ']' : '')), '');
    L.push('## Lessons (newest first)', '', '| Date | Project | What happened | Rule | Status |', '|---|---|---|---|---|', ...d.lessons.slice().reverse().map(l => `| ${l.date} | ${cell(l.project)} | ${cell(l.what)}${l.cause ? ' Cause: ' + cell(l.cause) : ''} | ${cell(l.rule)} | ${l.status === 'promoted' ? 'now a rule' : l.status === 'retired' ? 'retired' : l.count > 1 ? 'confirmed ' + l.count + ' times' : 'new'} |`), '');
    L.push('## Edits made with AI', '', '| Date | Project | Vibe | Music | Length | Recipe | Reaction |', '|---|---|---|---|---|---|---|', ...d.log.slice().reverse().map(e => `| ${e.date} | ${cell(e.project)} | ${cell(e.vibe)}${e.secondary ? ' + ' + e.secondary : ''} | ${cell(e.music)} | ${e.length ? e.length + ' s' : ''} | ${cell(e.recipe)} | ${cell(e.reaction)} |`), '');
    const waiting = d.feedback.filter(f => f.status === 'new'); if (waiting.length) L.push('## Review comments not yet turned into lessons', '', ...waiting.map(f => `- ${f.date}${f.project ? ', ' + f.project : ''}: ${f.text}`), '');
    L.push('## Reading the vibe', '', ...SIGNALS.map(s => '- ' + s), '');
    for (const v of d.vibes) L.push('### ' + v.name, '', 'Typical signals: ' + v.signals + '.', '', ...Object.entries(v.recipe).map(([k, t]) => `- **${k.replace(/_/g, ' ')}:** ${t}`), '');
    L.push('## Order of work', '', ...ORDER.map((s, i) => (i + 1) + '. ' + s), '', '## Checks before saying done', '', ...CHECKS.map(s => '- ' + s), '');
    const old = [...d.rules, ...d.lessons].filter(x => x.status === 'retired'); if (old.length) L.push('## Old rules', '', ...old.map(x => `- ${x.text || x.rule} (retired ${x.retired || ''}${x.why_retired ? ': ' + x.why_retired : ''})`), '');
    return L.join('\n');
  }

  // ---------------------------------------------------------------- the connector's tools
  async function execute(name, args, editor, tool) {
    if (name === 'get_editing_memory') return read(args);
    if (name === 'read_vibe') { lastRead = lastRead || 1; return readVibe(args, editor, tool); }
    if (name === 'add_lesson' || name === 'log_edit') {
      let project = ''; if (args.project_id) { try { project = (await editor('get_project', { project_id: args.project_id, detail: 'brief', fields: ['name'] })).name || ''; } catch (e) { if (name === 'log_edit') throw e; } }
      return name === 'add_lesson' ? addLesson({ ...args, project }) : logEdit({ ...args, project });
    }
    if (name === 'update_editing_memory') return update(args);
    throw Error('Unknown memory tool');
  }
  // an assistant that edits without having read the memory gets one reminder
  function nudge() { const now = Date.now(); if (now - lastRead < 6 * 3600e3 || now - lastNudge < 20 * 60e3) return null; lastNudge = now; return 'This person keeps an editing memory (their preferences, rules and lessons from earlier videos). Call get_editing_memory before more edits so the same feedback is not needed twice.'; }
  // everything, for the app's own window
  function all() { const d = load(); return { ...JSON.parse(JSON.stringify(d)), file: mdFile, signals: SIGNALS, order: ORDER, checks: CHECKS }; }
  function writeCopy() { load(); save(); return mdFile; }
  return { execute, read, digest, addLesson, logEdit, update, noteFeedback, nudge, all, writeCopy, markdown, TOOLS: MEMORY_TOOLS };
}
const MEMORY_TOOLS = new Set(['get_editing_memory', 'read_vibe', 'add_lesson', 'log_edit', 'update_editing_memory']);
module.exports = { createMemory, MEMORY_TOOLS, VIBES };
