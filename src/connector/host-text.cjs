'use strict';
/* 0.20: main-process side of the "text" wishlist tools.
   handlers: tool name -> async (args, context, editor, { run }) => data  (context.folders = allowed folders; editor(name, args) runs a renderer command)
   ipc: method -> async (...args) => value, reached from the page as native.wish('text', method, ...args)
   0.20 (phase 5): add_presenter_effect, effects around a person talking to camera that never cover the face
   (knowledge/craft/talking-head.md: each lasts 1.5 to 4 s, nothing over the face). Built from add_text (behind the
   person, or following the face) and add_graphic, so every one stays editable as ordinary layers. */
const plain = m => Object.assign(Error(m), { plain: true });
const r2 = v => Math.round(v * 100) / 100;
function presenterEffect(args, runTool) {
  const kind = args.kind, start = Math.max(0, +args.start || 0), end = r2(args.end != null ? Math.max(start + 0.5, +args.end) : start + 3), text = String(args.text || '').trim();
  if (end - start > 8) throw plain('Keep a presenter effect under 8 seconds; 1.5 to 4 s reads best.');
  const pid = args.project_id, side = args.side === 'left' ? -1 : 1, accent = /^#[0-9a-f]{6}$/i.test(args.color || '') ? args.color : '#FFE45C';
  if (kind === 'name_label') return runTool('add_graphic', { project_id: pid, kind: 'name_label', name: text.slice(0, 80) || 'Name', role: String(args.subtitle || '').slice(0, 120), start, end, x: 50, y: 80 });
  if (!text) throw plain('Give text: one to three words.');
  if (!args.clip_id) throw plain('Give clip_id: the clip the person is in.');
  if (kind === 'word_behind') return runTool('add_text', { project_id: pid, text: text.toUpperCase().slice(0, 24), font: 'Anton', size: Math.max(40, Math.min(110, 220 / Math.max(3, text.length))), weight: 900, color: args.color || '#FFFFFF', x: 50, y: 24, start, end, behind_subject: true });
  if (kind === 'side_label') return runTool('add_text', { project_id: pid, text: text.slice(0, 40), font: 'DM Sans', size: 22, weight: 800, color: '#111111', box: { color: accent, radius: 40, padding: 40 }, start, end, attach_to: { clip_id: args.clip_id, track: 'face', offset_x: 26 * side, offset_y: -2 } });
  if (kind === 'chest_label') return runTool('add_text', { project_id: pid, text: text.slice(0, 40), font: 'DM Sans', size: 20, weight: 800, color: '#FFFFFF', box: { color: '#111111', radius: 30, padding: 40 }, start, end, attach_to: { clip_id: args.clip_id, track: 'face', offset_x: 0, offset_y: 30 } });
  throw plain('kind must be word_behind, side_label, chest_label or name_label.');
}
module.exports = deps => ({
  handlers: {
    add_presenter_effect: async (args, context, editor, { run }) => { const r = await presenterEffect(args, (n, a) => run(n, a)); const data = r?.data ?? r; return { ...(data && typeof data === 'object' ? data : {}), note: 'Made from ordinary layers, so the person can move or restyle it. ' + (args.kind === 'word_behind' ? 'The word sits behind the person (a cut-out of the clip was made if there was none).' : args.kind === 'name_label' ? 'A name label low in the frame.' : 'It follows the face, beside it, never over it.') + ' check_film measures faces clear before you say the film is done.' }; }
  },
  ipc: { presenter: (projectId, args) => presenterEffect({ ...(args || {}), project_id: String(projectId) }, (n, a) => deps.execute(n, a)) }
});
module.exports.presenterEffect = presenterEffect;
