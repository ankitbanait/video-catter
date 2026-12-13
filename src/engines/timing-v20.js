(function (root) {
'use strict';
// 0.20 cutting to music: the pure maths behind align_moment, the beat lock, beat patterns for add_effect and
// guide (reference) tracks. Used by the window (wish-timing-v20.js, draft-v155.js) and the export (export.cjs).
const EPS = 1e-6;
const real = s => (s.clips || []).filter(c => c.asset !== 'blank');

// Beat times (timeline seconds, ascending) picked by a pattern. every: every Nth beat counted from the first beat at or
// after `from`; offset: in beats, may be a fraction (0.5 is halfway to the next beat) or negative; from / to: only
// beats in [from, to). Offsets past either end of the beats continue at the average beat length.
function beatPattern(times, { every = 1, offset = 0, from = -Infinity, to = Infinity } = {}) {
  const t = [...times].filter(Number.isFinite).sort((a, b) => a - b), n = t.length; if (!n) return [];
  every = Math.max(1, Math.round(every) || 1); offset = Number(offset) || 0;
  const step = n > 1 ? (t[n - 1] - t[0]) / (n - 1) : .5;
  const at = x => { if (x <= 0) return t[0] + x * step; if (x >= n - 1) return t[n - 1] + (x - n + 1) * step; const lo = Math.floor(x), f = x - lo; return t[lo] + f * (t[lo + 1] - t[lo]); };
  const inside = t.map((x, i) => i).filter(i => t[i] >= from - EPS && t[i] < to - EPS);
  if (!inside.length) return [];
  const first = inside[0];
  return inside.filter(i => (i - first) % every === 0).map(i => at(i + offset)).filter(x => x >= from - EPS && x < to - EPS).map(x => Math.round(x * 1e6) / 1e6);
}

// Where a moment of a clip's media lands, and how far the clip's footage can slide to put it at `target`.
// All in the clip's own units: start (timeline seconds where the clip starts), sp (project speed: media seconds per
// timeline second), inPoint / len (the clip's in point and length in media seconds), limit (media length available),
// moment (the media time of the frame). The clip keeps its place and length; only its in and out points move.
function alignSlide({ start, sp = 1, inPoint, len, limit, moment, target }) {
  const now = start + (moment - inPoint) / sp;
  const lo = Math.max(start, start + (moment - (limit - len)) / sp), hi = Math.min(start + len / sp, start + moment / sp);
  const newIn = moment - (target - start) * sp;
  const ok = newIn >= -EPS && newIn + len <= limit + EPS && target >= start - EPS && target <= start + len / sp + EPS;
  return { now, reach: lo <= hi + EPS ? [lo, hi] : null, ok, inPoint: ok ? Math.max(0, Math.min(limit - len, newIn)) : null, delta: ok ? Math.max(0, Math.min(limit - len, newIn)) - inPoint : null };
}

// The cuts between clips on the main track, in media seconds from the start (the same units as clip lengths).
function cutPositions(s) { const out = []; let t = 0; const list = real(s); for (const [i, c] of list.entries()) { t += c.end - c.start; if (i < list.length - 1) out.push({ after: c.id, at: t }); } return out; }
function cutsChanged(before, after) { const a = cutPositions(before), b = cutPositions(after); return a.length !== b.length || a.some((x, i) => x.after !== b[i].after || Math.abs(x.at - b[i].at) > 1e-6); }

// Nearest beat to t: {index, t, off}.
function nearestBeat(line, t) { let best = null; for (const [i, b] of line.entries()) if (!best || Math.abs(b - t) < Math.abs(best.t - t)) best = { index: i, t: b, off: b - t }; return best; }

// Guide (reference) sound: plays in the editor, never exported. A sound is a guide when it is marked so or sits on a
// track marked as a guide track.
function isGuide(s, x) { if (!x) return false; if (x.guide) return true; const t = (s.timelineTracks || []).find(y => y.id === x.trackId); return !!(t && t.guide); }
function guides(s) { return (s.audioClips || []).filter(x => isGuide(s, x)); }
function withoutGuides(s) { if (!s || !guides(s).length) return s; return { ...s, audioClips: (s.audioClips || []).filter(x => !isGuide(s, x)) }; }

const api = { beatPattern, alignSlide, cutPositions, cutsChanged, nearestBeat, isGuide, guides, withoutGuides };
if (typeof module === 'object') module.exports = api; else root.timingModelV20 = api;
})(globalThis);
