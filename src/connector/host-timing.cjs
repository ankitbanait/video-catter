'use strict';
/* 0.20: main-process side of the "timing" wishlist tools.
   handlers: tool name -> async (args, context, editor) => data  (context.folders = allowed folders; editor(name, args) runs a renderer command)
   ipc: method -> async (...args) => value, reached from the page as native.wish('timing', method, ...args) */
module.exports = deps => ({
  handlers: {
    // The file is checked against the allowed folders and imported by the host's own `assets` helper (as insert_clip
    // does); the window then puts it on a guide track (wish-timing-v20.js).
    async import_reference_audio(args, context, editor, { assets }) {
      const { file, ...rest } = args; if (typeof file !== 'string' || !file) throw Error('Give the file.');
      const list = await assets([file], context.folders);
      if (!list.length) throw Object.assign(Error(list.problems?.[0]?.problem || list.problems?.[0]?.reason || 'That file could not be added.'), { plain: true });
      if (!list[0].hasAudio && list[0].kind !== 'audio') throw Object.assign(Error('That file has no sound.'), { plain: true });
      await editor('import_media', { project_id: args.project_id, assets: [...list], add_to_timeline: false });
      return editor('_timing_add_guide', { ...rest, asset_id: list[0].id });
    }
  },
  ipc: {}
});
