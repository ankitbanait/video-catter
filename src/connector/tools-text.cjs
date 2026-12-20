'use strict';
/* 0.20: wishlist tools, area "text" (Text styling). Each entry uses the same tool() helper as tools.cjs.
   Read-only tools: permission 'read'; tools that change a project: 'edit' (they get request_id automatically).
   extend(find) adds the rich text options to add_text and update_elements. */
module.exports = ({ tool, id, seconds, percent, colour }) => {
  const hex = d => colour(d), num = (lo, hi, d) => ({ type: 'number', minimum: lo, maximum: hi, description: d });
  const run = { type: 'object', properties: { text: { type: 'string', minLength: 1, maxLength: 400 }, color: hex('#rrggbb.'), font: { type: 'string', minLength: 1, maxLength: 80, description: 'From list_fonts.' }, weight: num(100, 900), size: num(6, 200, 'Letter size, same scale as size.'), italic: { type: 'boolean' }, background: { type: ['string', 'null'], pattern: '^#[0-9a-fA-F]{6}$', description: 'Highlight colour behind these words.' } }, required: ['text'], additionalProperties: false };
  const rich = {
    runs: { type: ['array', 'null'], minItems: 1, maxItems: 40, items: run, description: 'Rich text (instead of text): the text as pieces in order, each with its own colour, font, weight, size, italic or highlight (fields left out use the layer\'s). Their texts joined become text. null goes back to plain text.' },
    italic: { type: 'boolean', description: 'Italic for the whole layer.' },
    stroke: { type: ['object', 'null'], properties: { color: hex('#rrggbb.'), width: num(0, 20, 'Percent of the letter size. 0 removes it.') }, additionalProperties: false, description: 'Outline around the letters. null removes it.' },
    shadow: { type: ['object', 'null'], properties: { color: hex('#rrggbb.'), blur: num(0, 100, 'Percent of the letter size.'), x: num(-50, 50, 'Offset, percent of the letter size.'), y: num(-50, 50), opacity: num(0, 100) }, additionalProperties: false, description: 'Drop shadow. Replaces the legibility shadow. null removes it.' },
    box: { type: ['object', 'null'], properties: { color: hex('#rrggbb.'), radius: num(0, 100, 'Corner radius, percent of the letter size.'), padding: num(0, 100, 'Percent of the letter size.'), opacity: num(0, 100) }, additionalProperties: false, description: 'A box behind the text. null removes it.' },
    tracking: num(-10, 50, 'Letter spacing, percent of the letter size.'),
    leading: num(70, 250, 'Line height, percent of the letter size.'),
    below: { type: ['string', 'null'], maxLength: 80, description: 'An element_id: place this layer under that one, gap apart, using both layers\' real drawn boxes. It is placed again when that layer changes. null stops following it.' },
    gap: num(0, 50, 'Space under the layer given in below, percent of the frame height. Default 1.5.'),
    anchor: { type: 'string', enum: ['top-left', 'top', 'top-right', 'left', 'centre', 'right', 'bottom-left', 'bottom', 'bottom-right'], description: 'Which point of the drawn text x and y place. Default centre (with below: top).' },
    snap_to_safe: { type: 'boolean', description: 'Moves the layer inside the platform safe area (Reels: nothing in the top 12 percent, right edge left of 88 percent, lower edge no lower than 68 percent). It does not change the size.' },
    platform: { type: 'string', enum: ['instagram', 'shorts', 'tiktok'], description: 'Safe area used for snap_to_safe and safe_area in the answer. Default instagram.' },
    animate_by: { type: 'string', enum: ['layer', 'word', 'letter'], description: 'Whether the entrance moves the whole text, each word or each letter.' },
    stagger: num(0, 0.5, 'Seconds between words or letters. Default 0.08 for words, 0.03 for letters.'),
    on_beat: { type: 'boolean', description: 'Moves the layer (keeping its length) so it starts on the nearest beat from find_beats.' },
    above_video: { type: 'boolean', description: 'Keeps the text above the video layers. Without it a video layer covers the text where they meet.' },
    behind_subject: { type: 'boolean', description: 'Puts the text behind the person: uses the cut-out layer of the clip under the text, making one with cut_out_person first if there is none (Mac and Windows; can take a minute). Only where the cut-out covers the text\'s time.' },
    attach_to: { type: ['object', 'null'], properties: { clip_id: { type: 'string', minLength: 1, maxLength: 80 }, track: { type: 'string', enum: ['person', 'face'] }, offset_x: num(-100, 100, 'Percent of the frame width from the tracked point.'), offset_y: num(-100, 100, 'Percent of the frame height. Negative is above.') }, required: ['clip_id'], additionalProperties: false, description: 'The text follows a person (or face) in that clip, on the Mac: the one nearest x, y of the call at the text\'s start, or else the biggest one near the middle. Uses the clip\'s position and size at the time of the call, not its keyframes or head lock; call again after moving or trimming the clip. null stops following.' }
  };
  const exits = { type: ['boolean', 'string'], enum: [true, false, 'fade', 'slide-up', 'slide-down', 'slide-left', 'slide-right', 'scale-down', 'wipe', 'typewriter'], description: 'Exit: true or "fade" fades out, false stays to the last frame, or a move: slide-up, slide-down, slide-left, slide-right, scale-down, wipe, typewriter (letters disappear from the end).' };
  return {
    group: ['text', 'Text styling'],
    tools: [
      tool('add_presenter_effect', 'edit', 'Add an effect around the speaker', 'Effects for a person talking to camera that never cover the face, each 1.5 to 4 s, made of ordinary layers: word_behind (one big word behind the person\'s head; a cut-out of the clip is made if there is none, which can take a minute), side_label (a short label beside the head that follows the face; side left or right), chest_label (a label below the face that follows it), name_label (name and role low in the frame; text is the name, subtitle the role). Use one at a time, on a spoken word, never the same one three times running.', { project_id: id, clip_id: { type: 'string', minLength: 1, maxLength: 80, description: 'The clip the person is in (not needed for name_label).' }, kind: { type: 'string', enum: ['word_behind', 'side_label', 'chest_label', 'name_label'] }, text: { type: 'string', minLength: 1, maxLength: 80 }, subtitle: { type: 'string', maxLength: 120 }, side: { type: 'string', enum: ['left', 'right'] }, color: hex('#rrggbb.'), start: seconds('Timeline seconds.'), end: seconds('Timeline seconds. Default start + 3.') }, ['project_id', 'kind', 'start']),
      tool('add_callout', 'edit', 'Add a drawn callout', 'Adds a hand-drawn arrow, circle or underline that points at a place in the frame and draws on like the animated icons. arrow: from from_x, from_y (default: below left of the point) to x, y. circle: around x, y, size wide. underline: under x, y, size wide. Coordinates are percent of the frame. It does not follow movement in the video.', { project_id: id, kind: { type: 'string', enum: ['arrow', 'circle', 'underline'] }, x: percent('Point, percent of the frame width.'), y: percent('Point, percent of the frame height.'), from_x: percent('Arrow start.'), from_y: percent('Arrow start.'), size: num(4, 90, 'Circle or underline width, percent of the frame width. Default 26 for a circle, 30 for an underline.'), color: hex('#rrggbb. Default #ffe14d.'), thickness: num(1, 10, 'Line width, tenths of a percent of the frame width. Default 9.'), start: seconds('Timeline seconds.'), end: seconds('Timeline seconds. Default start + 2.5.'), draw_on: { type: ['boolean', 'number'], minimum: 0.1, maximum: 3, description: 'true (default) draws the line on over 0.6 s, a number over that many seconds, false shows it at once.' } }, ['project_id', 'kind', 'x', 'y', 'start'])
    ],
    extend(find) {
      const add = find('add_text'), upd = find('update_elements');
      if (add) { Object.assign(add.inputSchema.properties, rich, { animate_out: exits }); add.inputSchema.required = add.inputSchema.required.filter(k => k !== 'text'); add.description += ' The answer also has safe_area: the platform safe box and whether the drawn text is inside it.'; }
      const item = upd?.inputSchema?.properties?.changes?.items;
      if (item) Object.assign(item.properties, rich, { animate_out: exits });
    }
  };
};
