/* 0.21: the kinds of video a first cut is made as. A kind fixes what must not depend on which AI model does the edit:
   the playbook it follows (knowledge/playbooks/presets.json), the text look (fonts, weights, sizes, entrances), the
   caption style and which basics run before the AI starts. The AI chooses what is shown and said; this file decides
   how it looks, and lint() puts back any text that left the look. Used by Home, the chat, main.cjs and the tests. */
(root => {
  'use strict';
  const sans = (font, weight, size, more = {}) => ({ font, weight, size, legibility: 'soft', animation: 'fade', upper: false, ...more });
  /* text looks. headline: the main line; accent: one word or line that carries the feeling; label: a name, place or tag in a pill */
  const LOOKS = {
    social: { name: 'Social', headline: sans('Inter', 800, 34, { legibility: 'strong', animation: 'word-rise' }), accent: sans('Fraunces', 600, 40, { italic: true, animation: 'mask-up' }), label: sans('Plus Jakarta Sans', 700, 22, { colour: '#111111', box: { color: '#ffffff', radius: 40, padding: 34, opacity: 100 }, legibility: 'none', animation: 'spring-pop' }) },
    diary: { name: 'Diary', headline: sans('Syne', 600, 32, { animation: 'word-rise' }), accent: sans('Fraunces', 600, 38, { italic: true, animation: 'fade' }), label: sans('DM Mono', 500, 20, { colour: '#ffffff', box: { color: '#111111', radius: 40, padding: 34, opacity: 72 }, legibility: 'none', animation: 'fade' }) },
    clean: { name: 'Clean', headline: sans('Plus Jakarta Sans', 800, 36, { legibility: 'strong', animation: 'mask-up' }), accent: sans('Plus Jakarta Sans', 600, 26, { animation: 'fade' }), label: sans('Plus Jakarta Sans', 700, 22, { colour: '#111111', box: { color: '#ffffff', radius: 40, padding: 34, opacity: 100 }, legibility: 'none', animation: 'spring-pop' }) },
    editorial: { name: 'Editorial', headline: sans('Fraunces', 600, 40, { animation: 'mask-up' }), accent: sans('Fraunces', 600, 40, { italic: true, animation: 'fade' }), label: sans('DM Sans', 600, 20, { animation: 'fade' }) }
  };
  const kind = (id, name, preset, look, o = {}) => ({ id, name, preset, look, speech: false, captions: null, text_share: .45, max_words: 6, ...o });
  const KINDS = [
    kind('reel', 'Reel or montage', 'event-recap', 'social', { hint: 'Clips cut to music: a trip, a game, an event, a day.', text_share: .4, max_words: 5, guide: ['Cut on the beat: find_beats on the music, then cut_to_beats. Shots of 0.6 to 1.6 s, the strongest moment in the first second.', 'Use each source clip at its best moment (find_moments), never the same moment twice, and mix wide, close and face.', 'Few words: a hook line, at most one short line per section, an end line. Most of the film has no text on it.', 'One speed ramp or freeze on the best moment, not on every shot.'] }),
    kind('talking', 'Talking to camera', 'reel-talking-head', 'social', { hint: 'One person speaking: advice, a story, an opinion.', speech: true, captions: 'word', text_share: .3, guide: ['The words are the film: keep the best take of each line, in the order of the script. Pauses and repeats are already cut.', 'A punch-in (scale 108 to 115) on new thoughts, never two in a row closer than 2 s.', 'Captions carry the words. Add a text only for the hook and for a number, name or list the voice says.', 'Show what is named (a picture, a screen, a number) for 2 to 4 s, at most one every 8 s.'] }),
    kind('vlog', 'Vlog', 'vlog', 'diary', { hint: 'A day or a trip as it happened, with you in it.', speech: true, captions: 'clean', guide: ['Open with the 4 to 6 best shots in 6 s, then tell it in the order it happened.', 'Keep real sound where someone speaks or laughs; music under the rest, lowered when someone speaks.', 'A place or time label at each new stop, small. One honest or funny moment plays uncut.'] }),
    kind('explainer', 'Explainer', 'faceless-explainer', 'clean', { hint: 'One idea explained with pictures, numbers and words.', speech: true, captions: 'clean', guide: ['One idea per 3 to 5 s. The picture changes when the voice names something new.', 'Numbers and names on screen exactly as said. Never a number that is not in the script.', 'At most six words on screen at a time, away from the face and the captions.'] }),
    kind('podcast', 'Podcast clip', 'podcast-clip', 'clean', { hint: 'People talking: the strongest minute, with captions.', speech: true, captions: 'word', text_share: .25, guide: ['Open on the strongest sentence. A name label the first time each person speaks.', 'Show who speaks; cut to the listener for a real reaction.', 'Cuts only. Captions always, names spelled right.'] }),
    kind('product', 'Product or ad', 'ad-30', 'editorial', { hint: 'A product shown well, with one clear message.', max_words: 5, guide: ['The product is on screen within the first second and in at least half of the shots.', 'One message: what it is, why it matters, what to do next. End on the name.', 'Slow, deliberate moves. No more than one text at a time.'] }),
    kind('tutorial', 'Tutorial', 'tutorial-screen', 'clean', { hint: 'How to do something, step by step.', speech: true, captions: 'clean', guide: ['Say what they will be able to do, then the steps in order with a step label each.', 'Zoom to what the voice names, then open up again. Cut waiting and mistakes.'] }),
    kind('story', 'Story or documentary', 'documentary-interview', 'editorial', { hint: 'A true story told with footage, photos and facts.', speech: true, captions: 'subtitle', guide: ['A cold open (the strongest moment or question), then the story in chapters.', 'Pictures follow the words. Let one strong picture a chapter run without text.', 'Facts as text only from the script: a date, a place, a name.'] })
  ];
  const byId = id => KINDS.find(k => k.id === String(id || '').toLowerCase()) || null;
  /* fonts and looks that read as an old template when an AI reaches for them on every line */
  const DATED = /^(anton|bebas neue|oswald|impact|bangers|archivo black|permanent marker|apple chancery|montserrat|league gothic|papyrus|comic sans ms|marker felt|chalkduster|zapfino|brush script mt|snell roundhand)$/i;
  const SERIF = /fraunces|dm serif|playfair|instrument serif|georgia|times|garamond|baskerville|didot/i, SCRIPT = /caveat|chancery|script|hand|zapfino|snell|marker|brush/i;
  const DATED_PRESETS = new Set(['r-strong', 'r-sticker', 'r-hook', 'r-bold-word', 'r-retro', 't-impact', 't-highlight', 'r-neon', 'r-pixel']);
  /* ALL CAPS lines become sentence case; a line that is one short word stays as written when it is not capitals */
  function sentence(text) {
    const t = String(text || ''), letters = t.replace(/[^\p{L}]/gu, ''); if (letters.length < 2 || letters !== letters.toUpperCase() || letters === letters.toLowerCase()) return t;
    return t.toLowerCase().replace(/(^|[.!?]\s+|\n)(\p{L})/gu, (m, a, b) => a + b.toUpperCase()).replace(/\bi\b/g, 'I');
  }
  const words = t => String(t || '').trim().split(/\s+/).filter(Boolean).length;
  /* Which texts left the kind's look, and what to set on each (update_elements fields). asked: the person's own words
     for this film; a font they named is theirs and stays. Returns { changes, notes }. */
  /* 0.21: the kind's look with the person's brand kit laid over it: their heading font on main lines and labels, their primary colour in the label pill */
  const lum = h => { const n = parseInt(String(h).slice(1), 16); return (.299 * (n >> 16 & 255) + .587 * (n >> 8 & 255) + .114 * (n & 255)) / 255; };
  function branded(look, brand) {
    if (!brand || !(brand.heading || brand.primary)) return look;
    const L = { ...look, headline: { ...look.headline }, label: { ...look.label, box: { ...look.label.box } }, name: look.name + ' look with your brand' };
    if (brand.heading) { L.headline.font = brand.heading; L.label.font = brand.body || brand.heading; }
    if (brand.primary && /^#[0-9a-f]{6}$/i.test(brand.primary)) { L.label.box.color = brand.primary; L.label.colour = lum(brand.primary) > .6 ? '#111111' : '#ffffff'; }
    return L;
  }
  function lint(elements, kindId, { asked = '', brandFont = '', brand = null } = {}) {
    const k = byId(kindId); if (!k) return { changes: [], notes: [] };
    const base = LOOKS[k.look], look = branded(base, brand), same = (x, y) => String(x || '').toLowerCase() === String(y || '').toLowerCase(); if (brand?.heading) brandFont = brandFont || brand.heading; let brandedN = 0;
    const keep = n => !!n && (String(asked).toLowerCase().includes(String(n).toLowerCase()) || (brandFont && String(n).toLowerCase() === String(brandFont).toLowerCase()));
    const titles = (elements || []).filter(e => e && e.kind === 'title' && typeof e.text === 'string' && e.text.trim() && (e.templateId === 'x-text' || DATED_PRESETS.has(e.templateId)));
    const changes = [], notes = []; let restyled = 0, cased = 0;
    for (const e of titles) {
      const font = String(e.font || ''), dated = DATED.test(font) || DATED_PRESETS.has(e.templateId), boxed = !!(e.box20 || (e.background && e.background !== 'transparent'));
      const caps = sentence(e.text) !== e.text || !!e.upper, c = { element_id: e.id };
      if (keep(font)) { continue; }
      if (look !== base && !dated && !same(font, look.headline.font) && !same(font, look.label.font)) { /* a text already in the kind's look takes the brand's font and pill */
        if (same(font, base.headline.font) && !same(base.headline.font, look.headline.font)) { c.font = look.headline.font; brandedN++; }
        else if (same(font, base.label.font)) { if (!same(base.label.font, look.label.font)) c.font = look.label.font; if (boxed && look.label.box.color !== base.label.box.color) { c.box = look.label.box; c.color = look.label.colour; } if (Object.keys(c).length > 1) brandedN++; }
      }
      if (dated) {
        const role = boxed ? 'label' : SERIF.test(font) || SCRIPT.test(font) ? 'accent' : 'headline', s = look[role];
        c.font = s.font; c.weight = s.weight; c.legibility = s.legibility; c.animation = s.animation; c.italic = !!s.italic; c.uppercase = false; c.stroke = null;
        c.size = Math.round(Math.min(+e.size || s.size, s.size * (words(e.text) <= 2 ? 1.25 : 1)));
        if (role === 'label') { c.color = s.colour; c.box = s.box; c.size = Math.min(c.size, s.size); } else if (/^#(ff[cd]|ffe|f[5-9]d)/i.test(String(e.colour || ''))) c.color = '#ffffff';
        restyled++;
      }
      if (caps && !keep('capitals') && !keep('caps')) { const t = sentence(e.text); if (t !== e.text) { c.text = t; cased++; } if (e.upper) c.uppercase = false; }
      if (Object.keys(c).length > 1) changes.push(c);
    }
    if (brandedN) notes.push(brandedN + ' text' + (brandedN > 1 ? 's' : '') + ' set in your brand font and colour');
    if (restyled) notes.push(restyled + ' text' + (restyled > 1 ? 's' : '') + ' set in the ' + look.name + ' look');
    if (cased) notes.push(cased + ' line' + (cased > 1 ? 's' : '') + ' taken out of capitals');
    return { changes, notes };
  }
  /* 0.21: stretches of a talking film where nothing changes on screen: no cut, no text, no overlay, no camera move */
  function coverage(state, kindId, { longest = 8, max = 4 } = {}) {
    const k = byId(kindId), clips = (state?.clips || []).filter(c => c && +c.end > +c.start), d = Math.max(0, ...clips.map(c => +c.end || 0)); if (!k || !k.speech || d < longest * 1.5) return [];
    const marks = new Set([0, d]); for (const c of clips) { marks.add(+c.start); if (c.moving) for (let x = +c.start; x < +c.end; x += longest - 1) marks.add(x); /* a clip with keyframes (a punch-in) is moving */ }
    for (const e of state?.elements || []) { if (!e || /caption|subtitle/i.test(String(e.kind) + ' ' + String(e.templateId || ''))) continue; if (Number.isFinite(+e.start)) marks.add(Math.max(0, +e.start)); if (Number.isFinite(+e.end)) marks.add(Math.min(d, +e.end)); }
    for (const o of state?.overlays || []) { if (Number.isFinite(+o?.start)) marks.add(+o.start); if (Number.isFinite(+o?.end)) marks.add(Math.min(d, +o.end)); }
    const t = [...marks].filter(x => x >= 0 && x <= d).sort((a, b) => a - b), gaps = []; for (let i = 1; i < t.length; i++) if (t[i] - t[i - 1] > longest) gaps.push([t[i - 1], t[i]]);
    return gaps.sort((a, b) => (b[1] - b[0]) - (a[1] - a[0])).slice(0, max).sort((a, b) => a[0] - b[0]).map(([a, b]) => ({ id: 'static', at: Math.round(a * 10) / 10, text: 'Nothing changes on screen for ' + Math.round(b - a) + ' s from ' + (Math.round(a * 10) / 10) + ' s: cover part of it with a cutaway from the footage (search_footage or footage_library), a slow punch-in (set_keyframes on scale, 100 to 108) or one short text beat.' }));
  }
  /* 0.21: a reference video's measured facts as a recipe (the form save_recipe writes): its pacing, opening, share of
     text and sound, with the kind's text look. apply_recipe and the director's brief use it like any saved recipe. */
  function recipeFromReference(a, kindId, name) {
    const k = byId(kindId) || byId(a?.sound?.speech ? 'talking' : 'reel'), L = LOOKS[k.look], avg = +a?.pacing?.average_shot || 2.5, r1 = x => Math.round(x * 10) / 10;
    const st = (role, s, more = {}) => ({ role, font: s.font, weight: s.weight, size: s.size, align: 'center', upper: false, colour: s.colour || '#ffffff', background: 'transparent', legibility: s.legibility, animation: s.animation, animationSpeed: 1, animateOut: true, ...(s.italic ? { italic: true } : {}), ...more });
    const guide = ['Cut about every ' + r1(avg) + ' s (the reference has ' + a.pacing.shots + ' shots in ' + a.duration + ' s, longest ' + a.pacing.longest_shot + ' s).',
      'Opening: ' + (a.hook?.first_cut != null ? 'first cut by ' + a.hook.first_cut + ' s' : 'one held opening shot') + (a.hook?.first_text != null ? ', first text by ' + a.hook.first_text + ' s' : ', no text in the opening') + (a.hook?.moves_in_first_second ? ', movement in the first second.' : '.')];
    if (a.picture) guide.push('Text on screen for about ' + Math.round(a.picture.text_share * 100) + ' percent of the film' + (a.picture.text_share > .02 && Object.keys(a.picture.text_where || {}).length ? ', mostly ' + Object.entries(a.picture.text_where).sort((x, y) => y[1] - x[1])[0][0] : '') + '; a face in about ' + Math.round(a.picture.faces_share * 100) + ' percent.');
    if (a.sound?.speech) guide.push('Speech at about ' + a.sound.speech.words_per_second + ' words a second, no pause longer than ' + a.sound.speech.longest_pause + ' s.');
    if (a.sound?.tempo_bpm) guide.push('Music near ' + a.sound.tempo_bpm + ' BPM; put cuts on its beats.');
    if (a.sound?.loudness != null) guide.push('Mix to about ' + a.sound.loudness + ' LUFS.');
    return { name: String(name || 'Like ' + (a.name || 'the reference')).replace(/\.[a-z0-9]{2,4}$/i, '').trim().slice(0, 60), note: ('Measured from the reference "' + (a.name || '') + '": ' + k.name.toLowerCase() + ', a cut every ' + r1(avg) + ' s.').slice(0, 300), saved: new Date().toISOString().slice(0, 10), from_reference: String(a.name || '').slice(0, 120),
      canvas: null, colour: { look: null, adjustments: {} }, text: [st('headline', L.headline), st('tag', L.label, L.label.box ? { box20: L.label.box } : {}), st('caption', { ...L.headline, size: 16, weight: 600 })],
      transitions: { most_used: { type: 'cut' }, share: 1 }, mix: null, music: a.sound?.tempo_bpm ? { name: 'About ' + a.sound.tempo_bpm + ' BPM, like the reference.' } : null, sound_effects: { count: 0, names: [] }, effects: [],
      pacing: { length_s: +a.duration || null, shots: a.pacing.shots, average_shot_s: r1(avg), by_part_s: { start: r1(Math.min(avg, a.hook?.first_cut || avg)), middle: r1(avg), end: r1(avg) } }, guide };
  }
  /* 0.21: text beats that sit on the caption line are moved to the top fifth (captions run the whole film) */
  function offCaptions(state) {
    if (!state?.captions) return { changes: [], notes: [] }; const capY = Number.isFinite(+state.captionY) ? +state.captionY : state.captionPosition === 'top' ? 16 : state.captionPosition === 'middle' ? 50 : 78, to = capY > 45 ? 17 : 80;
    const hit = (state.elements || []).filter(e => e && e.kind === 'title' && String(e.text || '').trim() && Number.isFinite(+e.y) && Math.abs(+e.y - capY) < 12 + Math.min(10, Math.ceil(String(e.text).length / 16) * 4));
    return { changes: hit.map(e => ({ element_id: e.id, y: to })), notes: hit.length ? [hit.length + ' text' + (hit.length > 1 ? 's' : '') + ' moved off the captions'] : [] };
  }
  /* the three opening lines the AI offers at the end of a first cut: "Hooks: a | b | c" */
  function hooks(summary) { const m = /^\s*(?:\*\*)?Hooks?(?:\*\*)?\s*:\s*(.+)$/im.exec(String(summary || '')); if (!m) return []; return m[1].split('|').map(x => x.replace(/^[\s"'“”*]+|[\s"'“”*.]+$/g, '')).filter(x => x && x.length <= 60).slice(0, 3); }
  /* the frames worth looking at: the middle of every shot and of every text, at most n */
  function watchTimes(state, n = 16) {
    const clips = (state?.clips || []).filter(c => +c.end > +c.start), d = Math.max(0, ...clips.map(c => +c.end || 0)), t = new Set([.4, Math.max(.4, d - .4)]);
    for (const e of state?.elements || []) if (e?.kind === 'title' && +e.end > +e.start) t.add((+e.start + +e.end) / 2);
    for (const c of clips) t.add((+c.start + +c.end) / 2);
    let a = [...t].filter(x => x >= 0 && x < d).sort((x, y) => x - y).map(x => Math.round(x * 10) / 10); a = a.filter((x, i) => !i || x - a[i - 1] >= .3);
    if (a.length > n) { const step = a.length / n; a = Array.from({ length: n }, (_, i) => a[Math.floor(i * step)]); }
    return a;
  }
  /* how much of the film has a text on it, and lines that are too long for the kind */
  function budget(elements, duration, kindId) {
    const k = byId(kindId), out = []; if (!k || !(duration > 0)) return out;
    const t = (elements || []).filter(e => e && e.kind === 'title' && String(e.text || '').trim()).map(e => [Math.max(0, +e.start || 0), Math.min(duration, +e.end || 0)]).filter(x => x[1] > x[0]).sort((a, b) => a[0] - b[0]);
    let on = 0, end = 0; for (const [a, b] of t) { if (b <= end) continue; on += b - Math.max(a, end); end = b; }
    if (on / duration > k.text_share + .15) out.push({ id: 'text-share', text: 'Text is on screen for ' + Math.round(on / duration * 100) + ' percent of the film; for this kind of video keep it under ' + Math.round(k.text_share * 100) + ' percent. Remove the lines that only repeat what the picture shows.' });
    const long = (elements || []).filter(e => e && e.kind === 'title' && words(e.text) > k.max_words + 3);
    if (long.length) out.push({ id: 'text-long', text: long.length + ' text' + (long.length > 1 ? 's are' : ' is') + ' longer than ' + k.max_words + ' words (' + long.slice(0, 3).map(e => '"' + String(e.text).replace(/\s+/g, ' ').slice(0, 40) + '" at ' + (Math.round(e.start * 10) / 10) + ' s').join(', ') + '). Shorten each to its key words.', at: long.map(e => e.start) });
    return out;
  }
  /* the instructions for the AI that makes a first cut (system prompt). done: what the app already did before the AI starts */
  function firstCutSystem(kindId, { done = [] } = {}) {
    const k = byId(kindId) || byId('reel'), look = LOOKS[k.look], st = s => s.font + ' ' + s.weight + (s.italic ? ' italic' : '') + ', size about ' + s.size;
    return `You are the editor inside Video Catter, a desktop video editor. A project holds the person's clips on the timeline in the order they were added. Make its first cut: a finished ${k.name.toLowerCase()} the person would post as it is. The first message has the project id and their brief. Work only on that project, in place, with the tools.

<kind>
${k.name}. ${k.hint}
${k.guide.map(g => '- ' + g).join('\n')}
The playbook for this kind (pacing, hook, sound) is in the brief below under "preset"; follow its numbers.
</kind>

<already_done>
${done.length ? 'The app did these before you started; do not repeat or undo them:\n' + done.map(d => '- ' + d).join('\n') : 'Nothing was prepared; grade the footage with auto_balance (finish true) once the cut is locked.'}
</already_done>

<look>
The look is fixed for this kind so that every film comes out consistent, whichever model edits it. Text uses only these three styles (add_text with these fonts, or the matching preset):
- Main line: ${st(look.headline)}, sentence case, white with a soft shadow, entrance ${look.headline.animation}.
- Accent, one word or short line that carries the feeling, at most twice in the film: ${st(look.accent)}.
- Label for a name, place or tag: ${st(look.label)}, in a rounded pill.
Never use heavy condensed capitals (Anton, Bebas Neue, Oswald, Impact), outlines around letters, yellow boxes, comic or script fonts, or a full stop after every word. Write lines the way a person types a caption: sentence case or lowercase, at most ${k.max_words} words. Text stays inside the safe zone, off faces, and is on screen for under ${Math.round(k.text_share * 100)} percent of the film: leave shots without text. The person's own words win over this look when they name a font, a colour or capitals.
${k.captions ? 'Captions: set_captions with style ' + k.captions + ' when the film has speech. With captions on, text beats go in the top fifth of the frame (y about 17), never within a fifth of the frame of the caption line.' : 'No captions unless someone speaks.'}
</look>

<how>
1. Read get_project once. For speech, get_transcript. For clips you have not seen, get_source_frames or describe_footage before choosing moments: never pick a moment blind.
2. Build the cut first (which moments, in what order, how long), then sound (music, levels), then text, in that order. Use apply_edits for many changes at once.
${k.speech ? '2b. A talking film needs something new on screen at least every 6 to 8 seconds: a cutaway from the person\'s other footage (search_footage, footage_library), a slow punch-in (set_keyframes on scale, 100 to about 108), or one short text beat. Cover the longest stretches first; never cover the moment a key point is said to camera.\n' : ''}2c. Sound finishes the film: music under the whole cut (ducked under speech), and a few sound effects on the hook and the big moments (add_sound_effects with density "light"${k.speech ? '' : ' or "normal"'}). The app adds effects itself if you add none.
3. Then check your own work before you stop: run check_project, look at one contact sheet (get_frames with at "cuts" or six to twelve times spread over the film) and fix what is wrong: a weak first second, the same shot twice, text over a face or cut off, a text that does not match its shot, empty or black frames, a jarring cut.
4. Stop when the checks pass. End with one line saying what the film is and anything you could not do, then a last line in exactly this form with three different opening lines the person could swap in for the first text (each at most 6 words, sentence case, no quotes):
Hooks: first option | second option | third option
</how>

Do not create, duplicate, render or export anything, and do not ask questions: decide, and note the decision in your last line.`;
  }
  const api = { KINDS, LOOKS, byId, lint, budget, sentence, firstCutSystem, DATED, coverage, hooks, watchTimes, branded, recipeFromReference, offCaptions };
  root.kindsV21 = api; if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
