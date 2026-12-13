'use strict';
/* 0.20: wishlist tools, area "picture" (Picture and colour). Each entry uses the same tool() helper as tools.cjs.
   Read-only tools: permission 'read'; tools that change a project: 'edit' (they get request_id automatically).
   extend() adds options to existing tools (set_clip, set_clips, freeze_frame, set_transitions, render, get_frames). */
module.exports = ({ tool, id, seconds, percent, colour }) => {
  const clipId = { type: 'string', minLength: 1, maxLength: 80 };
  const clipIds = d => ({ type: 'array', minItems: 1, maxItems: 40, items: clipId, description: d });
  const band = { type: 'number', minimum: -100, maximum: 100 };
  const LOOKS = ['none', 'vivid', 'fresh', 'warm', 'cool', 'sunset', 'teal', 'cinematic', 'film', 'matte', 'pastel', 'vintage', 'moody', 'bw', 'noir'];
  return {
    group: ['picture', 'Picture and colour'],
    tools: [
      tool('grade_report', 'read', 'Measure colour', 'Measures each clip on frames as they export (after its look and adjustments): white balance (cast and direction, from near-grey pixels), the main colours in the frame, skin hue on faces found on this Mac and whether it is in the usual skin range, saturation, brightness, and the share of clipped highlights and crushed shadows, with a plain verdict. Samples 3 frames per clip; it cannot judge taste or mixed lighting within a frame.', { project_id: id, clip_ids: clipIds('Default: every clip on the main track (up to 40).') }, ['project_id'], { idempotentHint: true }),
      tool('auto_balance', 'edit', 'Balance colour', 'Sets neutral white balance (warmth and tint) and, unless exposure is false, exposure from the clip\'s own frames, as ordinary Adjustments the person can change. Works from near-grey pixels, so a frame full of one strong colour (green walls) is not pushed to the opposite colour. The look or LUT stays on top. Answers what it set and the cast before and after.', { project_id: id, clip_ids: clipIds('Clips to balance.'), exposure: { type: 'boolean', description: 'Also set exposure. Default true.' } }, ['project_id', 'clip_ids']),
      tool('match_grade', 'edit', 'Match colour to a clip', 'Makes clips look like a reference clip: copies its look or LUT, then sets exposure, contrast, saturation, warmth and tint so brightness, contrast and colour balance match, measured on exported frames. Ordinary Adjustments the person can change. Cannot match a different scene exactly; the answer gives the remaining difference.', { project_id: id, clip_ids: clipIds('Clips to change.'), reference_clip_id: clipId }, ['project_id', 'clip_ids', 'reference_clip_id']),
      tool('get_look_previews', 'read', 'Compare looks', 'One contact sheet of the same frame of a clip with each look applied, labelled, drawn as it would export. Changes nothing.', { project_id: id, clip_id: clipId, looks: { type: 'array', minItems: 1, maxItems: 12, uniqueItems: true, items: { type: 'string', enum: LOOKS }, description: 'Looks from list_options; "none" shows the clip without a look.' }, time: seconds('Seconds from the start of the clip. Default: its middle.'), strength: percent('Look strength. Default 100.') }, ['project_id', 'clip_id', 'looks']),
      tool('auto_reframe', 'edit', 'Follow the subject', 'Keeps a clip on its subject when the frame is narrower than the footage (a landscape clip in 9:16): finds the person (macOS Vision) or the largest movement a few times a second, smooths the path and sets x keyframes (and y when there is room), never leaving an empty edge. Replaces the clip\'s x and y keyframes. Up to 3 minutes of clip.', { project_id: id, clip_id: clipId, subject: { type: 'string', enum: ['person', 'largest_motion'] }, scale: { type: 'number', minimum: 100, maximum: 300, description: 'Zoom to give room to follow. Default: the current scale (in Fill, 100 is enough for landscape in 9:16).' }, smoothness: { type: 'number', minimum: 0, maximum: 100, description: 'Higher is calmer. Default 60.' } }, ['project_id', 'clip_id', 'subject']),
      tool('add_layout', 'edit', 'Several clips in a layout', 'Shows several videos or pictures at once over the main video for a time: split-2 (side by side), split-2-vertical (top and bottom), grid-3 (one big and two small), grid-4 or stack (three rows). Each one becomes a video layer that fills its cell (cropped to fit) and can be changed with set_overlay. Layers play without sound. Give clip_ids (their footage is used from where each clip starts) or asset_ids.', { project_id: id, type: { type: 'string', enum: ['split-2', 'split-2-vertical', 'grid-3', 'grid-4', 'stack'] }, clip_ids: { type: 'array', minItems: 1, maxItems: 4, items: clipId }, asset_ids: { type: 'array', minItems: 1, maxItems: 4, items: clipId }, start: seconds('Timeline seconds.'), end: seconds('Timeline seconds.'), gap: { type: 'number', minimum: 0, maximum: 5, description: 'Space between cells, percent of the frame width; the main video shows through it. Default 0.' } }, ['project_id', 'type', 'start', 'end'])
    ],
    extend(find) {
      const sc = find('set_clip');
      if (sc) {
        const adj = sc.inputSchema.properties.adjustments; // the same object set_clips uses
        Object.assign(adj.properties, {
          tint: { ...band, description: 'Green (minus) to magenta (plus).' }, highlights: { ...band, description: 'Minus brings back bright parts.' }, shadows: { ...band, description: 'Plus lifts dark parts.' },
          vibrance: { ...band, description: 'Plus boosts weak colours more than strong ones; minus calms strong colours.' },
          hsl: { type: 'object', properties: Object.fromEntries(['red', 'orange', 'yellow', 'green', 'aqua', 'blue', 'purple', 'magenta'].map(k => [k, band])), additionalProperties: false, description: 'Saturation of one colour range only, -100 (grey) to 100 (double). Skin is mostly orange; red also touches it a little.' }
        });
        const look = sc.inputSchema.properties.look; look.required = []; look.description = 'preset, or strength alone to change the strength of the current look or LUT.';
      }
      const ff = find('freeze_frame');
      if (ff) { Object.assign(ff.inputSchema.properties, { cut_out: { type: 'boolean', description: 'Also cut the person out of the still (macOS subject lift) and lay them over it: the player card.' }, outline: colour('Outline colour around the cut-out person, #rrggbb. Default none.'), dim_background: percent('With cut_out: how much darker the background still is. Default 40.') }); ff.description += ' cut_out: true lifts the person out of the still onto a layer above it, with an optional outline and a darker background.'; }
      const st = find('set_transitions');
      if (st) st.description += ' Two more types: "match_cut" moves each cut (by up to 0.5 s each way, within the footage) to the moment of strongest motion so the cut lands on the action, and adds no effect; "mask_wipe" wipes to the next clip through the outline of the person in the outgoing clip (found on this Mac; a plain wipe where no person is found).';
      const r = find('render');
      if (r) r.inputSchema.properties.without_text = { type: 'boolean', description: 'A clean version: no titles, text, captions, icons or stickers (for A/B posting).' };
      const gf = find('get_frames');
      if (gf) { Object.assign(gf.inputSchema.properties, { snapshot: { type: 'string', minLength: 1, maxLength: 60, description: 'Take the frames from this named snapshot (list_snapshots) instead of the project as it is now.' }, compare_snapshot: { type: 'string', minLength: 1, maxLength: 60, description: 'Show each time twice, side by side: now (left) and this snapshot (right).' } }); }
    }
  };
};
