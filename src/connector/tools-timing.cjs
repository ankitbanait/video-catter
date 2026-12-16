'use strict';
/* 0.20: wishlist tools, area "timing" (Cutting to music). Each entry uses the same tool() helper as tools.cjs.
   Read-only tools: permission 'read'; tools that change a project: 'edit' (they get request_id automatically). */
module.exports = ({ tool, id, seconds, percent, colour, files, shape }) => ({
  group: ['timing', 'Cutting to music'],
  tools: [
    tool('set_speed_curve', 'edit', 'Speed ramp a clip', 'Changes a video clip\'s speed over time (fast, slow, fast in one clip). keys: time is seconds in the media file (inside the footage the clip uses), speed 0.1 to 8, ease how speed moves from the key before (linear, in, out, in-out; default in-out). The speed holds before the first key and after the last. The app makes a re-timed copy (seconds; smooth slow motion takes longer), so preview and export play the same ramp. A ramped clip has no sound of its own; sounds on audio tracks keep their length. The answer gives the clip\'s new length and where each key lands on the timeline. Speed 1 everywhere: use set_clip_speed with speed 1 to go back to normal.', {
      project_id: id, clip_id: { type: 'string', minLength: 1, maxLength: 80 },
      keys: { type: 'array', minItems: 1, maxItems: 60, items: { type: 'object', properties: { time: seconds('Seconds in the media file.'), speed: { type: 'number', minimum: 0.1, maximum: 8 }, ease: { type: 'string', enum: ['linear', 'in', 'out', 'in-out'] } }, required: ['time', 'speed'], additionalProperties: false } },
      smooth_slow_motion: { type: 'boolean', description: 'Make in-between frames by motion interpolation where the clip is slowed (no repeated frames). Slower to prepare; the copy is at most 1920 px on its long side. Default false.' },
      source_start: seconds('Optional: footage to use starts here (seconds in the media file). Default: what the clip uses now.'),
      source_end: seconds('Optional: footage to use ends here (seconds in the media file).')
    }, ['project_id', 'clip_id', 'keys']),
    tool('align_moment', 'edit', 'Land a moment on a time or beat', 'Slides a clip\'s footage inside it (in and out points move together; the clip keeps its place and length) so that one frame of the media lands exactly on a timeline time or on a beat from find_beats. The moment must be able to fall inside the clip: the answer says the times it can reach if not. Works on clips at normal speed, at a constant speed (the re-timed copy is made again) and on speed ramps when the ramped copy has room.', {
      project_id: id, clip_id: { type: 'string', minLength: 1, maxLength: 80 },
      source_time: seconds('The frame to place: seconds in the media file.'),
      timeline_time: seconds('Where it should land, seconds on the timeline.'),
      beat_index: { type: 'integer', minimum: 0, maximum: 5000, description: 'Or: land it on this beat (0 is the first beat find_beats listed).' }
    }, ['project_id', 'clip_id', 'source_time']),
    tool('set_beat_lock', 'edit', 'Lock cuts to beats', 'Turns the project setting "lock cuts to beats" on or off. While on, any edit that moves a cut on the main track (speed changes, trims, inserts, deletes) moves the cuts back to their nearest beats from find_beats; fixed clips keep their length and place. Turning it on snaps the cuts now. Needs find_beats first. Edits made by hand in the editor are not re-snapped.', {
      project_id: id, on: { type: 'boolean' },
      fixed_clip_ids: { type: 'array', maxItems: 1000, items: { type: 'string', minLength: 1, maxLength: 80 }, description: 'Clips the lock never changes. Replaces the list; leave out to keep it.' }
    }, ['project_id', 'on']),
    tool('import_reference_audio', 'edit', 'Add a guide track', 'Adds a sound file (for example the song Instagram will play) on its own guide track from the start of the video. It plays in the editor and find_beats, cut_to_beats and align_moment can use it, but it is never exported or rendered. Remove it with set_audio_clip remove.', {
      project_id: id, file: { type: 'string', minLength: 2, maxLength: 1024, description: 'Absolute path of an audio or video file inside an allowed folder.' },
      start: seconds('Timeline seconds where it starts. Default 0.'), source_in: seconds('Start inside the file. Default 0.'), volume: percent('Level in the editor. Default 100.')
    }, ['project_id', 'file'])
  ],
  extend(find) {
    const fx = find('add_effect');
    if (fx) {
      fx.description += ' With on_beats, every, from, to and offset pick a pattern (for example every 4th beat between 7 s and 18 s).';
      Object.assign(fx.inputSchema.properties, {
        every: { type: 'integer', minimum: 1, maximum: 64, description: 'With on_beats: every Nth beat, counted from the first beat in the range. Default 1.' },
        from: seconds('With on_beats: only beats from here (timeline seconds). Sets the range when start is left out.'),
        to: seconds('With on_beats: only beats before this. Sets the range when end is left out (default the video end).'),
        offset: { type: 'number', minimum: -16, maximum: 16, description: 'With on_beats: move each effect by this many beats (0.5 is halfway to the next beat).' }
      });
    }
    const music = find('set_music');
    if (music) {
      music.description = 'Adds music under the whole video, lowered while people speak, or removes it. With "Prefer my sound library" on (Settings > Sounds), a track in the person\'s own folders whose name matches is used first, then the built-in library (names from list_presets). The answer says which was used.';
      music.inputSchema.properties.track.description = 'Track name (the person\'s own music or list_presets), or null to remove the music.';
    }
    const sfx = find('add_sound_effects');
    if (sfx) sfx.description += ' With "Prefer my sound library" on, the person\'s own sounds are used wherever one fits and built-in ones only where none does; the answer counts both.';
    const check = find('check_project');
    if (check) check.description += ' It also says when a guide track is present (it is never exported).';
  }
});
