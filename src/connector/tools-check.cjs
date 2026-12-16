'use strict';
/* 0.24: the automatic check. Measured in src/connector/host-check.cjs on frames and sound as they export; fixes run in src/check-v24.js. */
module.exports = ({ tool, id, seconds }) => ({
  group: ['check', 'Checking'],
  tools: [
    tool('review_video', 'edit', 'Check and repair', 'Checks the video, one chapter or a stretch as it would export: black or very dark pictures, gaps, the same picture twice, text that is hard to read on what is behind it, too short to read, outside the frame, or hidden behind a video layer, photos that stand still, narration that is old, uneven, or longer than its shots, loud clip sound under a voice, and everything check_project and check_chapter find. With fix true it repairs what has one clear answer (undo_last_edit takes it back; undo_steps says when there are more), checks that part again and answers what it fixed and what is left; shots are never swapped, as the person approved them, but a repeated shot comes with others to propose. Run it with fix true after every chapter, before showing the person. Takes about a third of a second per picture.', { project_id: id, chapter_id: { type: 'string', minLength: 1, maxLength: 40, description: 'Only this chapter (get_story).' }, start: seconds('Or only from here, timeline seconds.'), end: seconds('To here.'), fix: { type: 'boolean', description: 'Default false: report only.' }, platform: { type: 'string', enum: ['instagram', 'shorts', 'tiktok'] } }, ['project_id'])
  ]
});
