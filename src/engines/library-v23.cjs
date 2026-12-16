'use strict';
/* 0.22: the footage library, the part without files or programs: how a clip is split into shots, how a shot is judged, and the
   search. The main-process side is src/connector/host-library.cjs. */
const r2 = n => Math.round(n * 100) / 100, clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const MAX_SHOT = 8, MIN_SHOT = 0.6;

// The shots of one clip: at every cut, and long takes in equal parts of at most MAX_SHOT seconds. Pieces too short to use join the one before.
function split(duration, cuts = []) {
  const at = [0, ...[...new Set(cuts)].filter(t => t > 0 && t < duration).sort((a, b) => a - b), duration], whole = [];
  for (let i = 0; i + 1 < at.length; i++) { if (whole.length && at[i + 1] - at[i] < MIN_SHOT) whole[whole.length - 1][1] = at[i + 1]; else whole.push([at[i], at[i + 1]]); }
  if (whole.length > 1 && whole[0][1] - whole[0][0] < MIN_SHOT) { whole[1][0] = whole[0][0]; whole.shift(); }
  return whole.flatMap(([a, b], take) => { const n = Math.max(1, Math.ceil((b - a) / MAX_SHOT - 0.05)); return Array.from({ length: n }, (_, k) => ({ start: r2(a + (b - a) * k / n), end: r2(a + (b - a) * (k + 1) / n), take })); });
}
// Where to look inside a shot: once for a short one, twice for a longer one.
const looks = s => (s.end - s.start < 4 ? [0.5] : [0.25, 0.75]).map(k => r2(s.start + (s.end - s.start) * k));

const mean = l => l.length ? l.reduce((a, b) => a + b, 0) / l.length : null;
// One shot from its measurements. seen: what Vision found at each look; shake: [[second, score]]; blur: [[time, value]]; sounds: [{t, d, c}]; words: [{text, start, end}]
function judge(shot, { seen = [], shake = [], blur = [], sounds = [], words = [] } = {}) {
  const inside = (t, len = 0) => t + len > shot.start + 0.01 && t < shot.end - 0.01, out = { ...shot }, labels = new Map();
  for (const s of seen) for (const [name, conf] of s.labels || []) labels.set(name, Math.max(labels.get(name) || 0, conf));
  out.labels = [...labels].sort((a, b) => b[1] - a[1]).slice(0, 14).map(([n, c]) => [n, r2(c)]);
  out.people = Math.max(0, ...seen.map(s => Math.max(s.people || 0, s.faces || 0))); out.faces = Math.max(0, ...seen.map(s => s.faces || 0));
  const light = mean(seen.map(s => s.light).filter(Number.isFinite)); if (light != null) out.light = r2(light);
  const hash = seen.map(s => s.hash).find(Boolean); if (hash) out.hash = hash;
  const sh = shake.filter(([k]) => inside(k, 1)), b = mean(blur.filter(([t]) => inside(t)).map(x => x[1]));
  if (sh.length) { out.shake = Math.round(mean(sh.map(x => x[1])));
    // the calmest three seconds, when the shot is long enough to choose
    if (shot.end - shot.start >= 4 && sh.length >= 4) { let best = null; for (let i = 0; i + 3 <= sh.length; i++) { const v = mean(sh.slice(i, i + 3).map(x => x[1])), a = Math.max(shot.start, sh[i][0]); if (a + 3 <= shot.end + 0.01 && (!best || v < best.v - 0.5)) best = { v, a }; } if (best) out.best = [r2(best.a), r2(best.a + 3)]; } }
  if (b != null) out.blur = r2(b);
  const heard = new Map(); let n = 0; for (const w of sounds) if (inside(w.t, w.d)) { n++; for (const [k, c] of Object.entries(w.c || {})) heard.set(k, Math.max(heard.get(k) || 0, c)); }
  out.sounds = [...heard].filter(x => x[1] >= 0.3).sort((p, q) => q[1] - p[1]).slice(0, 5).map(x => x[0]);
  const said = words.filter(w => inside((w.start + w.end) / 2)).map(w => w.text).join(' ').replace(/\s+/g, ' ').trim(); if (said) out.speech = said.slice(0, 600);
  let q = 100; if (out.shake != null) q -= out.shake * 0.5; if (b != null) q -= clamp((b - 4) * 6, 0, 35); if (light != null) q -= light < 0.12 ? (0.12 - light) * 250 : light > 0.9 ? (light - 0.9) * 300 : 0;
  out.quality = Math.round(clamp(q, 0, 100)); return out;
}

// ------------------------------------------------------------------ search
const STOP = new Set('a an and at by for from in into is it its of on or over some shot shots clip clips video footage the to with show showing'.split(' '));
const stem = w => { w = w.toLowerCase(); if (w.length > 5 && w.endsWith('ing')) w = w.slice(0, -3); else if (w.length > 4 && w.endsWith('ies')) w = w.slice(0, -3) + 'y'; else if (w.length > 4 && /(ch|sh|ss|x)es$/.test(w)) w = w.slice(0, -2); else if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) w = w.slice(0, -1); return w.length > 4 && w.endsWith('e') ? w.slice(0, -1) : w.length > 4 && /([bdgklmnprt])\1$/.test(w) ? w.slice(0, -1) : w; };
const words = t => String(t || '').toLowerCase().normalize('NFC').split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean);
const tokens = t => [...new Set(words(t).filter(w => !STOP.has(w)).map(stem))];
// Words that mean the same to someone looking for a shot. Every group works in both directions.
const GROUPS = ['sunrise dawn sunset dusk twilight', 'temple shrine mandir monastery pagoda', 'mountain hill peak summit himalaya', 'snow snowy glacier ice', 'river stream creek water', 'lake pond water', 'sea ocean beach coast shore', 'road street highway path trail', 'car vehicle automobile taxi', 'bike bicycle motorcycle scooter', 'forest tree wood jungle', 'crowd people audience group', 'person people man woman human adult', 'child kid baby boy girl', 'food meal dish cooking', 'night dark evening', 'sky cloud', 'building house structure architecture', 'phone smartphone cellphone', 'computer laptop screen monitor', 'talk speech speak conversation', 'laugh laughter giggling', 'applause clapping cheering', 'tent camp camping', 'horse mule pony', 'trek hike walk', 'flower blossom', 'boat ship'].map(g => g.split(' ').map(stem));
const alike = t => { const s = new Set(); for (const g of GROUPS) if (g.includes(t)) g.forEach(x => s.add(x)); s.delete(t); return s; };
const partOfDay = h => !Number.isFinite(h) ? '' : h < 4 ? 'night' : h < 7 ? 'dawn sunrise morning' : h < 11 ? 'morning' : h < 15 ? 'noon afternoon' : h < 17 ? 'afternoon' : h < 20 ? 'evening sunset dusk' : 'night';
const shape = f => !f.width || !f.height ? '' : f.width > f.height * 1.05 ? 'horizontal landscape wide' : f.height > f.width * 1.05 ? 'vertical portrait' : 'square';
// What a shot can be found by: [words, weight]
function fields(f, s) {
  const list = [[tokens(s.text), 5], [tokens((s.tags || []).join(' ')), 5], [tokens(s.speech), 3], [tokens(f.name.replace(/\.[^.]+$/, '')), 2], [tokens(f.place), 1.5], [tokens(partOfDay(f.hour)), 1.2], [tokens(shape(f)), 1], [tokens((s.sounds || []).join(' ')), 2]];
  for (const [name, conf] of s.labels || []) list.push([tokens(name), 1.5 + 2 * conf]);
  if (s.people > 0) list.push([tokens(s.people >= 5 ? 'people crowd' : s.people > 1 ? 'people' : 'person'), 2]);
  return list;
}
function scoreOf(f, s, query) {
  let total = 0, hit = 0; const list = fields(f, s);
  for (const q of query) { let best = 0; for (const [ws, weight] of list) for (const w of ws) { const k = w === q.t ? 1 : q.near.has(w) ? 0.55 : q.t.length > 3 && w.startsWith(q.t) ? 0.7 : 0; if (k * weight > best) best = k * weight; } if (best) hit++; total += best; }
  return hit ? total * (hit / query.length) : 0;
}
const apart = (a, b) => { if (!a || !b || a.length !== b.length) return 64; let n = 0; for (let i = 0; i < a.length; i++) { let x = parseInt(a[i], 16) ^ parseInt(b[i], 16); while (x) { n += x & 1; x >>= 1; } } return n; };
/* files: [{key, path, name, place, kind, width, height, hour, shots}]. Returns the best shots first; the next part of the same take, or a
   picture that looks the same, is left out unless repeats is asked for. */
function search(files, o = {}) {
  const query = tokens(o.query).map(t => ({ t, near: alike(t) })), out = [];
  for (const f of files) f.shots.forEach((s, i) => {
    const len = s.end - s.start, still = f.kind === 'image';
    if (o.kind && o.kind !== f.kind) return; if (o.orientation && !shape(f).split(' ').includes(o.orientation)) return;
    if (o.min_seconds && !still && len < o.min_seconds - 0.05) return; if (o.min_quality != null && s.quality < o.min_quality) return; if (o.steady && s.shake != null && s.shake >= 30) return;
    if (o.people === 'none' && s.people > 0) return; if (o.people === 'one' && s.people !== 1) return; if (o.people === 'some' && !(s.people > 0)) return; if (o.people === 'many' && !(s.people >= 4)) return;
    if (o.sound && !(s.sounds || []).some(x => tokens(x).some(w => tokens(o.sound).includes(w)))) return; if (o.described === false && s.text) return; if (o.described === true && !s.text) return;
    const match = query.length ? scoreOf(f, s, query) : 1; if (!match) return;
    out.push({ id: f.key.slice(0, 8) + '-' + (i + 1), f, s, score: match * (0.6 + 0.4 * s.quality / 100) * (s.rating ? 0.7 + s.rating * 0.12 : 1) });
  });
  if (query.length || !o.in_order) out.sort((a, b) => b.score - a.score || (a.f.name < b.f.name ? -1 : a.f.name > b.f.name ? 1 : a.s.start - b.s.start));
  if (o.repeats) return out;
  const kept = []; for (const x of out) if (!kept.some(k => (k.f === x.f && k.s.take === x.s.take && apart(k.s.hash, x.s.hash) <= 10) || apart(k.s.hash, x.s.hash) <= 3)) kept.push(x);
  return kept;
}
// The words the library knows, most used first: what to try when a search finds nothing.
function vocabulary(files, n = 60) { const c = new Map(); for (const f of files) for (const s of f.shots) for (const [name, conf] of s.labels || []) if (conf > 0.3) c.set(name, (c.get(name) || 0) + 1); return [...c].sort((a, b) => b[1] - a[1]).slice(0, n).map(x => x[0]); }
module.exports = { split, looks, judge, search, vocabulary, tokens, apart, partOfDay };
